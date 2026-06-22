USE eduvault;

ALTER TABLE users
  MODIFY role ENUM('student', 'teacher', 'admin') NOT NULL DEFAULT 'student';

ALTER TABLE users
  ADD COLUMN phone VARCHAR(20) NULL AFTER department,
  ADD COLUMN assigned_subject VARCHAR(50) NULL AFTER phone,
  ADD COLUMN status ENUM('active', 'pending', 'rejected') NOT NULL DEFAULT 'active' AFTER assigned_subject,
  ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT FALSE AFTER status,
  ADD COLUMN email_verification_token_hash CHAR(64) NULL AFTER email_verified,
  ADD COLUMN email_verification_expires_at DATETIME NULL AFTER email_verification_token_hash,
  ADD COLUMN reset_password_token_hash CHAR(64) NULL AFTER email_verification_expires_at,
  ADD COLUMN reset_password_expires_at DATETIME NULL AFTER reset_password_token_hash,
  ADD COLUMN failed_login_attempts INT NOT NULL DEFAULT 0 AFTER reset_password_expires_at,
  ADD COLUMN locked_until DATETIME NULL AFTER failed_login_attempts,
  ADD COLUMN last_login_at DATETIME NULL AFTER locked_until,
  ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at;

ALTER TABLE resources
  ADD COLUMN status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending' AFTER uploader_id,
  ADD COLUMN rejection_reason TEXT NULL AFTER status,
  ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at;

CREATE TABLE IF NOT EXISTS bookmarks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  resource_id INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_bookmarks_user_resource (user_id, resource_id),
  INDEX idx_bookmarks_user_created (user_id, created_at),
  CONSTRAINT fk_bookmarks_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_bookmarks_resource
    FOREIGN KEY (resource_id) REFERENCES resources(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ratings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  resource_id INT NOT NULL,
  rating TINYINT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ratings_user_resource (user_id, resource_id),
  INDEX idx_ratings_resource (resource_id),
  CONSTRAINT chk_rating_range CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT fk_ratings_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ratings_resource
    FOREIGN KEY (resource_id) REFERENCES resources(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_refresh_user (user_id),
  INDEX idx_refresh_active (token_hash, expires_at, revoked_at),
  CONSTRAINT fk_refresh_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE INDEX idx_users_role_status ON users (role, status);
CREATE INDEX idx_users_assigned_subject ON users (assigned_subject);
CREATE INDEX idx_users_reset_token ON users (reset_password_token_hash);
CREATE INDEX idx_users_email_verify_token ON users (email_verification_token_hash);
CREATE INDEX idx_resources_subject_status_created ON resources (subject, status, created_at);
CREATE INDEX idx_resources_title ON resources (title);
CREATE INDEX idx_resources_topic ON resources (topic);
CREATE INDEX idx_resources_uploader_status ON resources (uploader_id, status);
CREATE INDEX idx_resources_status_created ON resources (status, created_at);
CREATE INDEX idx_downloads_resource_time ON download_logs (resource_id, downloaded_at);
CREATE INDEX idx_downloads_user_time ON download_logs (user_id, downloaded_at);
