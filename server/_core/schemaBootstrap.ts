import type { Connection } from "mysql2/promise";

/**
 * Idempotent schema ensure for production deploys.
 * NEVER drops/truncates data — only ADD COLUMN / CREATE TABLE IF NOT EXISTS.
 * Preserves existing users, tasks, messages and responsible names.
 */
export async function ensureProductionSchema(connection: Connection): Promise<void> {
  console.log("[SchemaBootstrap] Ensuring required columns/tables exist...");

  const statements = [
    // users.displayName used by chat identity and task ownership UI
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS displayName VARCHAR(255) NULL`,
    // Snapshot of sender display name at message time (fixes multi-user bubbles)
    `ALTER TABLE messages ADD COLUMN IF NOT EXISTS senderName VARCHAR(255) NULL`,
    // Task responsibility fields already relied on by the app
    `ALTER TABLE tasks ADD COLUMN IF NOT EXISTS assignedToName VARCHAR(255) NULL`,
    `ALTER TABLE tasks ADD COLUMN IF NOT EXISTS taskNumber INT NULL`,
    `ALTER TABLE tasks ADD COLUMN IF NOT EXISTS lastResponseMessageId INT NULL`,
    `ALTER TABLE tasks ADD COLUMN IF NOT EXISTS completedAt TIMESTAMP NULL`,
    // Reply threading
    `ALTER TABLE messages ADD COLUMN IF NOT EXISTS replyToId INT NULL`,
    // Room invite password (optional legacy)
    `ALTER TABLE chatRooms ADD COLUMN IF NOT EXISTS invitePassword VARCHAR(255) NULL`,
    // Auth — password_hash for email+password login (NULL for existing users, set on first access)
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS passwordHash VARCHAR(255) NULL`,
    // Thumbs-up / joinha reactions (new table — no impact on existing rows)
    `CREATE TABLE IF NOT EXISTS messageReactions (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      messageId INT NOT NULL,
      userId INT NOT NULL,
      emoji VARCHAR(32) NOT NULL DEFAULT 'thumbsup',
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_message_user_emoji (messageId, userId, emoji),
      KEY idx_messageReactions_messageId (messageId)
    )`,
    // Phase 0: membership/invite tables ready for Phase 1 (empty until backfill/logic)
    `CREATE TABLE IF NOT EXISTS roomInvites (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      chatRoomId INT NOT NULL,
      inviteToken VARCHAR(64) NOT NULL,
      createdBy INT NOT NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      expiresAt TIMESTAMP NULL,
      UNIQUE KEY uq_roomInvites_token (inviteToken),
      KEY idx_roomInvites_chatRoomId (chatRoomId)
    )`,
    `CREATE TABLE IF NOT EXISTS roomMembers (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      chatRoomId INT NOT NULL,
      userId INT NOT NULL,
      isAdmin TINYINT(1) NOT NULL DEFAULT 0,
      status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
      joinedAt TIMESTAMP NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_roomMembers_room_user (chatRoomId, userId),
      KEY idx_roomMembers_userId (userId),
      KEY idx_roomMembers_chatRoomId (chatRoomId)
    )`,
    // Per-user unread cursor (WhatsApp-style room badges)
    `CREATE TABLE IF NOT EXISTS roomReadState (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      chatRoomId INT NOT NULL,
      userId INT NOT NULL,
      lastReadMessageId INT NOT NULL DEFAULT 0,
      lastReadAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_roomReadState_room_user (chatRoomId, userId),
      KEY idx_roomReadState_userId (userId)
    )`,
    // Personal tasks — tarefas individuais fora de salas (ADDITIVE, não toca em tasks/chat)
    `CREATE TABLE IF NOT EXISTS personalTasks (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      userId INT NOT NULL,
      description TEXT NOT NULL,
      priority ENUM('low','medium','high') NOT NULL DEFAULT 'medium',
      dueDate TIMESTAMP NULL,
      status ENUM('pending','completed','cancelled') NOT NULL DEFAULT 'pending',
      completedAt TIMESTAMP NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY idx_personalTasks_user (userId)
    )`,
    `CREATE TABLE IF NOT EXISTS taskProgress (
      kind ENUM('room','personal') NOT NULL,
      taskId INT NOT NULL,
      stage ENUM('not_started','in_progress','blocked') NOT NULL,
      UNIQUE KEY progress_target (kind, taskId)
    )`,
    `CREATE TABLE IF NOT EXISTS taskStageHistory (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      kind ENUM('room','personal') NOT NULL,
      taskId INT NOT NULL,
      authorId INT NOT NULL,
      fromStage ENUM('not_started','in_progress','blocked') NOT NULL,
      toStage ENUM('not_started','in_progress','blocked') NOT NULL,
      createdAt TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      KEY history_target (kind, taskId, id)
    )`,
    `CREATE TABLE IF NOT EXISTS taskComments (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      kind ENUM('room','personal') NOT NULL,
      taskId INT NOT NULL,
      authorId INT NOT NULL,
      body TEXT NOT NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY comments_target (kind, taskId, id)
    )`,
  ];

  for (const sql of statements) {
    try {
      await connection.execute(sql);
    } catch (error: any) {
      const msg = String(error?.message || error);
      // TiDB/MySQL variants without IF NOT EXISTS for columns
      if (
        msg.includes("Duplicate column") ||
        msg.includes("already exists") ||
        error?.code === "ER_DUP_FIELDNAME" ||
        error?.errno === 1060
      ) {
        continue;
      }
      // Fallback: try without IF NOT EXISTS
      if (sql.includes("ADD COLUMN IF NOT EXISTS")) {
        const fallback = sql.replace("ADD COLUMN IF NOT EXISTS", "ADD COLUMN");
        try {
          await connection.execute(fallback);
        } catch (fallbackError: any) {
          const fmsg = String(fallbackError?.message || fallbackError);
          if (
            fmsg.includes("Duplicate column") ||
            fmsg.includes("already exists") ||
            fallbackError?.code === "ER_DUP_FIELDNAME" ||
            fallbackError?.errno === 1060
          ) {
            continue;
          }
          console.warn("[SchemaBootstrap] Warning:", fmsg);
        }
        continue;
      }
      console.warn("[SchemaBootstrap] Warning:", msg);
    }
  }

  // Backfill senderName from users when missing (preserve authorship without changing IDs)
  try {
    await connection.execute(`
      UPDATE messages m
      INNER JOIN users u ON u.id = m.senderId
      SET m.senderName = COALESCE(NULLIF(u.displayName, ''), NULLIF(u.name, ''), CONCAT('User ', u.id))
      WHERE m.senderName IS NULL OR m.senderName = ''
    `);
  } catch (error) {
    console.warn("[SchemaBootstrap] senderName backfill skipped:", error);
  }

  // Keep displayName filled from name when empty (same people, stable labels)
  try {
    await connection.execute(`
      UPDATE users
      SET displayName = name
      WHERE (displayName IS NULL OR displayName = '')
        AND name IS NOT NULL
        AND name != ''
    `);
  } catch (error) {
    console.warn("[SchemaBootstrap] displayName backfill skipped:", error);
  }

  // Link tasks.assignedToId from assignedToName when possible (no rename/overwrite of names)
  try {
    await connection.execute(`
      UPDATE tasks t
      INNER JOIN users u ON (
        u.displayName = t.assignedToName
        OR u.name = t.assignedToName
      )
      SET t.assignedToId = u.id
      WHERE t.assignedToName IS NOT NULL
        AND t.assignedToName != ''
        AND (t.assignedToId IS NULL OR t.assignedToId = 0)
    `);
  } catch (error) {
    console.warn("[SchemaBootstrap] assignedToId backfill skipped:", error);
  }

  // Do not infer historical completion dates from updatedAt. A task edit or
  // migration can update that column without representing task completion.
  // Existing completedAt values remain untouched; historical recovery must use
  // a verified backup/audit source rather than an automatic data rewrite.
  console.log("[SchemaBootstrap] Done (data-preserving).");
}
