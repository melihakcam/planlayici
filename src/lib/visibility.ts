/** Kullanıcının görebildiği görevler: kendi görevleri ve ortak projelerdeki tüm görevler. (tasks t takma adıyla) */
export const VISIBLE = `(t.user_id = @me OR t.project_id IN (SELECT id FROM projects WHERE shared = 1))`;

/**
 * Kullanıcının kendi planına giren görevler: ona atananlar, "ikimiz" olanlar ve atanmamış kendi görevleri.
 * Başkasına atanmış ortak işler görünür ama kullanıcının otomatik planına girmez.
 */
export const ASSIGNED_TO_ME = `(t.assignee = @me OR t.assignee = 'ikimiz' OR (t.assignee IS NULL AND t.user_id = @me))`;
