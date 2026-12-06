import { all, get, run, uid } from "./db";
import { createEvent, deleteEvent, updateEvent } from "./events";
import { undoOps, UNDO_TTL_MS, type UndoSnapshot } from "./engine/undo";
import { VISIBLE } from "./visibility";

/** Otomatik plan değişikliklerinin geri alma görüntüleri (kullanıcıya özel, 24 saat geçerli). */

export type UndoEntry = { id: string; kind: string; label: string; createdMs: number; expiresMs: number };

export async function saveUndo(snap: UndoSnapshot, now = Date.now()): Promise<string> {
  const id = uid();
  await run(
    "INSERT INTO plan_undo (id, user_id, kind, label, snapshot, created_ms, expires_ms) VALUES (?, @me, ?, ?, ?, ?, ?)",
    [id, snap.kind, snap.label, JSON.stringify(snap), now, now + UNDO_TTL_MS],
  );
  return id;
}

/** Süresi dolmamış, kullanılmamış geri alma kayıtları (en yeni önce). */
export async function listUndo(now = Date.now()): Promise<UndoEntry[]> {
  const rows = await all<{ id: string; kind: string; label: string; created_ms: number; expires_ms: number }>(
    `SELECT id, kind, label, created_ms, expires_ms FROM plan_undo
     WHERE user_id = @me AND used_ms IS NULL AND kind <> 'gorev-silme' AND expires_ms > ? ORDER BY created_ms DESC LIMIT 5`,
    [now],
  );
  return rows.map((r) => ({ id: r.id, kind: r.kind, label: r.label, createdMs: Number(r.created_ms), expiresMs: Number(r.expires_ms) }));
}

const inList = (n: number) => Array.from({ length: n }, () => "?").join(",");

/**
 * Bir otomatik değişikliği geri alır. Yalnızca görüntüde adı geçen bloklara dokunulur; sonucu kaydedilmiş
 * (başlanmış/bitmiş) bloklar yerinde kalır. Aynı görüntü iki kez uygulanmaz.
 */
export async function applyUndo(id: string, now = Date.now()) {
  const row = await get<{ snapshot: string; expires_ms: number; used_ms: number | null }>(
    "SELECT snapshot, expires_ms, used_ms FROM plan_undo WHERE id = ? AND user_id = @me",
    [id],
  );
  if (!row) throw new Error("Geri alınacak değişiklik bulunamadı");
  const snap = JSON.parse(row.snapshot) as UndoSnapshot;

  const ids = [...new Set([...snap.created, ...snap.moved.map((m) => m.id)])];
  const live = ids.length
    ? await all<{ id: string }>(`SELECT id FROM events WHERE user_id = @me AND deleted = 0 AND id IN (${inList(ids.length)})`, ids)
    : [];
  const answered = ids.length
    ? await all<{ event_id: string }>(`SELECT event_id FROM block_outcomes WHERE user_id = @me AND event_id IN (${inList(ids.length)})`, ids)
    : [];
  const ops = undoOps(snap, {
    liveIds: new Set(live.map((r) => r.id)),
    answeredIds: new Set(answered.map((r) => r.event_id)),
    expiresMs: Number(row.expires_ms),
    now,
    used: row.used_ms !== null,
  });
  if (!ops.ok) throw new Error(ops.reason ?? "Geri alınamadı");

  // Önce kaydı "kullanıldı" say: aynı anda gelen ikinci istek bir şey yapmasın.
  const claimed = await run("UPDATE plan_undo SET used_ms = ? WHERE id = ? AND user_id = @me AND used_ms IS NULL", [now, id]);
  if (!claimed.changes) throw new Error("Bu değişiklik zaten geri alındı");

  // Geri alınan yeniden planın blokları, otomatik mod tarafından bir daha kendiliğinden taşınmaz
  // (kullanıcı kararı: "olduğu gibi kalsın"). Bugün ekranındaki öneri kartı yine görünür.
  const hold = (eventId: string) =>
    snap.kind === "yenidenplan"
      ? run("INSERT INTO plan_hold (user_id, event_id, created_ms) VALUES (@me, ?, ?) ON CONFLICT (user_id, event_id) DO NOTHING", [eventId, now])
      : Promise.resolve();
  // Görevin "ana blok" bağlantısı silinen bloğu gösteriyordu; yeni bloğa geri bağla (başka blok bağlandıysa dokunma).
  const relink = (b: { id: string; taskId: string; linked?: boolean }, newId: string) =>
    b.linked
      ? run("UPDATE tasks SET event_id = ? WHERE id = ? AND (event_id IS NULL OR event_id = ?) AND (user_id = @me OR project_id IN (SELECT id FROM projects WHERE shared = 1))", [newId, b.taskId, b.id])
      : Promise.resolve();
  try {
    let removed = 0;
    let restored = 0;
    // Geri alınan kendiliğinden yerleşim, bir sonraki zamanlayıcı turunda aynen geri gelmesin: bu işler artık
    // kendiliğinden plana alınmaz (elle "Planla" ile yine planlanabilir).
    if (snap.kind === "kuyruk" && ops.deleteIds.length) {
      await run(
        `UPDATE tasks SET auto_queue = -1 WHERE id IN (SELECT task_id FROM events WHERE user_id = @me AND task_id IS NOT NULL AND id IN (${inList(ops.deleteIds.length)}))`,
        ops.deleteIds,
      );
    }
    for (const eid of ops.deleteIds) {
      await deleteEvent(eid).catch(() => {});
      removed++;
    }
    for (const m of ops.restoreMoves) {
      await updateEvent(m.id, { start: new Date(m.fromStartMs).toISOString(), end: new Date(m.fromEndMs).toISOString() });
      restored++;
    }
    for (const b of ops.recreate) {
      // Görev bu arada bittiyse ya da silindiyse bloğu geri koyma.
      const t = await get<{ id: string }>("SELECT t.id FROM tasks t WHERE t.id = ? AND t.status = 'todo' AND " + VISIBLE, [b.taskId]);
      if (!t) continue;
      try {
        const ev = await createEvent({
          title: b.title,
          description: b.description,
          location: b.location,
          start: new Date(b.startMs).toISOString(),
          end: new Date(b.endMs).toISOString(),
          colorId: b.colorId,
          reminderMin: b.reminderMin,
          taskId: b.taskId,
          calendarId: b.calendarId,
          auto: true,
        });
        restored++;
        await relink(b, ev.id);
        await hold(ev.id);
      } catch {
        // Takvim artık yazılabilir değilse varsayılan takvime yazmayı dene
        const ev = await createEvent({
          title: b.title,
          description: b.description,
          location: b.location,
          start: new Date(b.startMs).toISOString(),
          end: new Date(b.endMs).toISOString(),
          colorId: b.colorId,
          reminderMin: b.reminderMin,
          taskId: b.taskId,
          auto: true,
        }).catch(() => null);
        if (ev) {
          await relink(b, ev.id);
          await hold(ev.id);
        }
      }
    }
    if (ops.dropOutcomeEventIds.length) {
      await run(
        `DELETE FROM block_outcomes WHERE user_id = @me AND outcome = 'skipped' AND event_id IN (${inList(ops.dropOutcomeEventIds.length)})`,
        ops.dropOutcomeEventIds,
      );
    }
    if (ops.unbump.length) {
      await run(
        `UPDATE task_user SET postponed = GREATEST(postponed - 1, 0) WHERE user_id = @me AND task_id IN (${inList(ops.unbump.length)})`,
        ops.unbump,
      );
    }
    for (const d of ops.days) {
      if (d.prev === null) await run("DELETE FROM task_day WHERE user_id = @me AND task_id = ? AND kind = ?", [d.taskId, d.kind]);
      else
        await run(
          `INSERT INTO task_day (user_id, task_id, date, kind) VALUES (@me, ?, ?, ?)
           ON CONFLICT (user_id, task_id, kind) DO UPDATE SET date = excluded.date`,
          [d.taskId, d.prev, d.kind],
        );
    }
    for (const d of ops.detached) await run("UPDATE events SET task_id = ? WHERE id = ? AND user_id = @me", [d.taskId, d.id]);
    if (ops.dailyPlan) {
      await run(
        `INSERT INTO daily_plans (user_id, date, planned_at) VALUES (@me, ?, ?)
         ON CONFLICT (user_id, date) DO UPDATE SET planned_at = EXCLUDED.planned_at`,
        [ops.dailyPlan.date, ops.dailyPlan.prevPlannedAt],
      );
    }
    return { removed, restored, kept: ops.keptIds.length, label: snap.label };
  } catch (e) {
    await run("UPDATE plan_undo SET used_ms = NULL WHERE id = ? AND user_id = @me", [id]);
    throw e;
  }
}

/** Eski kayıtları temizler (3 günden eski). */
export async function pruneUndo(now = Date.now()) {
  await run("DELETE FROM plan_undo WHERE created_ms < ?", [now - 3 * 864e5]);
  await run("DELETE FROM briefs WHERE created_ms < ?", [now - 14 * 864e5]);
  await run("DELETE FROM plan_hold WHERE created_ms < ?", [now - 10 * 864e5]);
}
