-- Add in-app customer-to-business conversations.
-- Run once against the existing `findloc` database after taking a backup.

CREATE TABLE chat_conversations (
  conversation_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  umkm_id INT UNSIGNED NOT NULL,
  customer_id INT UNSIGNED NOT NULL,
  last_message_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (conversation_id),
  UNIQUE KEY uq_chat_customer_umkm (customer_id, umkm_id),
  KEY idx_chat_umkm_last_message (umkm_id, last_message_at),
  CONSTRAINT fk_chat_conversations_umkm
    FOREIGN KEY (umkm_id) REFERENCES umkm (umkm_id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_conversations_customer
    FOREIGN KEY (customer_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE chat_messages (
  message_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  conversation_id INT UNSIGNED NOT NULL,
  sender_id INT UNSIGNED NOT NULL,
  body VARCHAR(2000) NOT NULL,
  read_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (message_id),
  KEY idx_chat_messages_conversation (conversation_id, message_id),
  KEY idx_chat_messages_unread (conversation_id, sender_id, read_at),
  CONSTRAINT fk_chat_messages_conversation
    FOREIGN KEY (conversation_id) REFERENCES chat_conversations (conversation_id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_messages_sender
    FOREIGN KEY (sender_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
