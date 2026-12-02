-- AlterTable cash_transactions: tambah enum reversal & kolom reversal_of_id
ALTER TABLE `cash_transactions`
  MODIFY COLUMN `classification` ENUM(
    'INITIAL_BALANCE',
    'BALANCE_ADJUSTMENT',
    'INCOME',
    'EXPENSE',
    'RECURRING_PAYMENT',
    'TRANSFER_IN',
    'TRANSFER_OUT',
    'DEBT_DISBURSEMENT',
    'DEBT_REPAYMENT',
    'DEBT_REPAYMENT_REVERSAL',
    'RECEIVABLE_DISBURSEMENT',
    'RECEIVABLE_REPAYMENT',
    'RECEIVABLE_REPAYMENT_REVERSAL',
    'DONATION'
  ) NOT NULL,
  ADD COLUMN `reversal_of_id` INTEGER NULL,
  ADD UNIQUE INDEX `cash_transactions_reversal_of_id_key`(`reversal_of_id`);

ALTER TABLE `cash_transactions`
  ADD CONSTRAINT `cash_transactions_reversal_of_id_fkey`
  FOREIGN KEY (`reversal_of_id`) REFERENCES `cash_transactions`(`id`)
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable debts: soft delete metadata
ALTER TABLE `debts`
  ADD COLUMN `is_deleted` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `deleted_at` DATETIME(3) NULL,
  ADD COLUMN `delete_reason` VARCHAR(500) NULL,
  ADD INDEX `debts_is_deleted_type_status_idx`(`is_deleted`, `type`, `status`);

-- AlterTable debt_payments: status valid/cancelled & alasan pembatalan
ALTER TABLE `debt_payments`
  ADD COLUMN `status` ENUM('VALID', 'CANCELLED') NOT NULL DEFAULT 'VALID',
  ADD COLUMN `cancelled_at` DATETIME(3) NULL,
  ADD COLUMN `cancel_reason` VARCHAR(500) NULL,
  DROP INDEX `debt_payments_debt_id_idx`,
  ADD INDEX `debt_payments_debt_id_status_idx`(`debt_id`, `status`);

-- CreateTable debt_audit_logs
CREATE TABLE `debt_audit_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `debt_id` INTEGER NULL,
    `wallet_id` INTEGER NULL,
    `payment_id` INTEGER NULL,
    `action` ENUM('DEBT_CREATED', 'PAYMENT_ADDED', 'PAYMENT_REVERSED', 'DEBT_ARCHIVED', 'DEBT_DELETED_PERMANENT', 'DEBT_RESTORED') NOT NULL,
    `previous_amount` DECIMAL(18, 2) NULL,
    `new_amount` DECIMAL(18, 2) NULL,
    `description` VARCHAR(500) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `debt_audit_logs_debt_id_created_at_idx`(`debt_id`, `created_at`),
    INDEX `debt_audit_logs_action_idx`(`action`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `debt_audit_logs`
  ADD CONSTRAINT `debt_audit_logs_debt_id_fkey`
  FOREIGN KEY (`debt_id`) REFERENCES `debts`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `debt_audit_logs`
  ADD CONSTRAINT `debt_audit_logs_wallet_id_fkey`
  FOREIGN KEY (`wallet_id`) REFERENCES `wallets`(`id`)
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable savings_goals: ARCHIVED status, soft delete metadata, & relasi expense pembelian
ALTER TABLE `savings_goals`
  MODIFY COLUMN `status` ENUM('ACTIVE', 'ACHIEVED', 'PAUSED', 'CANCELLED', 'COMPLETED', 'PURCHASED', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN `previous_status` ENUM('ACTIVE', 'ACHIEVED', 'PAUSED', 'CANCELLED', 'COMPLETED', 'PURCHASED', 'ARCHIVED') NULL,
  ADD COLUMN `is_deleted` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `deleted_at` DATETIME(3) NULL,
  ADD COLUMN `delete_reason` VARCHAR(500) NULL,
  ADD INDEX `savings_goals_is_deleted_status_idx`(`is_deleted`, `status`),
  ADD INDEX `savings_goals_purchased_expense_id_idx`(`purchased_expense_id`);

ALTER TABLE `savings_goals`
  ADD CONSTRAINT `savings_goals_purchased_expense_id_fkey`
  FOREIGN KEY (`purchased_expense_id`) REFERENCES `expenses`(`id`)
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable savings_audit_logs: enum arsip/pulih/hapus & goal_id nullable agar histori audit delete tetap terjaga
ALTER TABLE `savings_audit_logs`
  DROP FOREIGN KEY `savings_audit_logs_goal_id_fkey`,
  MODIFY COLUMN `goal_id` INTEGER NULL,
  MODIFY COLUMN `action` ENUM(
    'GOAL_CREATED',
    'GOAL_UPDATED',
    'STATUS_CHANGED',
    'CONTRIBUTION_ADDED',
    'CONTRIBUTION_UPDATED',
    'CONTRIBUTION_CANCELLED',
    'ALLOCATION_RELEASED',
    'GOAL_PURCHASED',
    'GOAL_ARCHIVED',
    'GOAL_DELETED_PERMANENT',
    'GOAL_RESTORED'
  ) NOT NULL;

ALTER TABLE `savings_audit_logs`
  ADD CONSTRAINT `savings_audit_logs_goal_id_fkey`
  FOREIGN KEY (`goal_id`) REFERENCES `savings_goals`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;
