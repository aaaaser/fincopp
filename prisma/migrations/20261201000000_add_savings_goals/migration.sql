-- AlterTable notifications enum
ALTER TABLE `notifications`
  MODIFY COLUMN `type` ENUM(
    'RECURRING_UPCOMING',
    'RECURRING_DUE',
    'RECURRING_OVERDUE',
    'DEBT_UPCOMING',
    'DEBT_OVERDUE',
    'RECEIVABLE_UPCOMING',
    'RECEIVABLE_OVERDUE',
    'SAVINGS_GOAL_ACHIEVED'
  ) NOT NULL;

-- CreateTable savings_goals
CREATE TABLE `savings_goals` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(150) NOT NULL,
    `image_url` TEXT NULL,
    `category` ENUM('ELEKTRONIK', 'KENDARAAN', 'PENDIDIKAN', 'LIBURAN', 'KEBUTUHAN_PRIBADI', 'PERALATAN_KERJA', 'LAINNYA') NOT NULL DEFAULT 'LAINNYA',
    `description` TEXT NULL,
    `target_amount` DECIMAL(18, 2) NOT NULL,
    `start_date` DATE NOT NULL,
    `target_date` DATE NULL,
    `priority` ENUM('LOW', 'MEDIUM', 'HIGH') NOT NULL DEFAULT 'MEDIUM',
    `notes` TEXT NULL,
    `status` ENUM('ACTIVE', 'ACHIEVED', 'PAUSED', 'CANCELLED', 'COMPLETED', 'PURCHASED') NOT NULL DEFAULT 'ACTIVE',
    `purchased_expense_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `savings_goals_status_priority_idx`(`status`, `priority`),
    INDEX `savings_goals_category_idx`(`category`),
    INDEX `savings_goals_target_date_idx`(`target_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable savings_goal_allocations
CREATE TABLE `savings_goal_allocations` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `goal_id` INTEGER NOT NULL,
    `wallet_id` INTEGER NOT NULL,
    `allocated_amount` DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `savings_goal_allocations_goal_id_wallet_id_key`(`goal_id`, `wallet_id`),
    INDEX `savings_goal_allocations_wallet_id_idx`(`wallet_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable savings_contributions
CREATE TABLE `savings_contributions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `goal_id` INTEGER NOT NULL,
    `wallet_id` INTEGER NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `contribution_date` DATE NOT NULL,
    `note` TEXT NULL,
    `status` ENUM('VALID', 'CANCELLED') NOT NULL DEFAULT 'VALID',
    `cancelled_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `savings_contributions_goal_id_status_idx`(`goal_id`, `status`),
    INDEX `savings_contributions_wallet_id_status_idx`(`wallet_id`, `status`),
    INDEX `savings_contributions_contribution_date_idx`(`contribution_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable savings_audit_logs
CREATE TABLE `savings_audit_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `goal_id` INTEGER NOT NULL,
    `wallet_id` INTEGER NULL,
    `contribution_id` INTEGER NULL,
    `action` ENUM('GOAL_CREATED', 'GOAL_UPDATED', 'STATUS_CHANGED', 'CONTRIBUTION_ADDED', 'CONTRIBUTION_UPDATED', 'CONTRIBUTION_CANCELLED', 'ALLOCATION_RELEASED', 'GOAL_PURCHASED') NOT NULL,
    `previous_amount` DECIMAL(18, 2) NULL,
    `new_amount` DECIMAL(18, 2) NULL,
    `description` VARCHAR(500) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `savings_audit_logs_goal_id_created_at_idx`(`goal_id`, `created_at`),
    INDEX `savings_audit_logs_action_idx`(`action`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `savings_goal_allocations` ADD CONSTRAINT `savings_goal_allocations_goal_id_fkey` FOREIGN KEY (`goal_id`) REFERENCES `savings_goals`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `savings_goal_allocations` ADD CONSTRAINT `savings_goal_allocations_wallet_id_fkey` FOREIGN KEY (`wallet_id`) REFERENCES `wallets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `savings_contributions` ADD CONSTRAINT `savings_contributions_goal_id_fkey` FOREIGN KEY (`goal_id`) REFERENCES `savings_goals`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `savings_contributions` ADD CONSTRAINT `savings_contributions_wallet_id_fkey` FOREIGN KEY (`wallet_id`) REFERENCES `wallets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `savings_audit_logs` ADD CONSTRAINT `savings_audit_logs_goal_id_fkey` FOREIGN KEY (`goal_id`) REFERENCES `savings_goals`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `savings_audit_logs` ADD CONSTRAINT `savings_audit_logs_wallet_id_fkey` FOREIGN KEY (`wallet_id`) REFERENCES `wallets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
