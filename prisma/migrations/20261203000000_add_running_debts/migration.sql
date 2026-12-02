-- AlterTable cash_transactions: tambah enum RUNNING_DEBT_PAYMENT, RUNNING_DEBT_PAYMENT_REVERSAL & reference_type RUNNING_DEBT_ENTRY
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
    'RUNNING_DEBT_PAYMENT',
    'RUNNING_DEBT_PAYMENT_REVERSAL',
    'DONATION'
  ) NOT NULL,
  MODIFY COLUMN `reference_type` ENUM(
    'WALLET',
    'WALLET_TRANSFER',
    'INCOME',
    'EXPENSE',
    'RECURRING_EXPENSE_PAYMENT',
    'DEBT',
    'DEBT_PAYMENT',
    'RUNNING_DEBT_ENTRY',
    'DONATION'
  ) NOT NULL;

-- CreateTable running_debt_accounts
CREATE TABLE `running_debt_accounts` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `store_name` VARCHAR(150) NOT NULL,
    `owner_name` VARCHAR(150) NULL,
    `phone_number` VARCHAR(40) NULL,
    `address` TEXT NULL,
    `initial_balance` DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
    `total_charged` DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
    `total_paid` DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
    `current_balance` DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
    `start_date` DATE NOT NULL,
    `due_date` DATE NULL,
    `last_transaction_at` DATETIME(3) NULL,
    `status` ENUM('ACTIVE', 'SETTLED', 'OVERDUE', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
    `notes` TEXT NULL,
    `is_deleted` BOOLEAN NOT NULL DEFAULT false,
    `deleted_at` DATETIME(3) NULL,
    `delete_reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `running_debt_accounts_is_deleted_status_idx`(`is_deleted`, `status`),
    INDEX `running_debt_accounts_due_date_idx`(`due_date`),
    INDEX `running_debt_accounts_last_transaction_at_idx`(`last_transaction_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable running_debt_entries
CREATE TABLE `running_debt_entries` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `account_id` INTEGER NOT NULL,
    `entry_type` ENUM('CHARGE', 'PAYMENT') NOT NULL,
    `status` ENUM('VALID', 'CANCELLED') NOT NULL DEFAULT 'VALID',
    `transaction_date` DATE NOT NULL,
    `description` VARCHAR(255) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `balance_after` DECIMAL(18, 2) NOT NULL,
    `wallet_id` INTEGER NULL,
    `cash_transaction_id` INTEGER NULL,
    `idempotency_key` VARCHAR(100) NULL,
    `notes` TEXT NULL,
    `cancelled_at` DATETIME(3) NULL,
    `cancel_reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `running_debt_entries_cash_transaction_id_key`(`cash_transaction_id`),
    UNIQUE INDEX `running_debt_entries_idempotency_key_key`(`idempotency_key`),
    INDEX `running_debt_entries_account_id_status_transaction_date_idx`(`account_id`, `status`, `transaction_date`),
    INDEX `running_debt_entries_wallet_id_idx`(`wallet_id`),
    INDEX `running_debt_entries_entry_type_status_transaction_date_idx`(`entry_type`, `status`, `transaction_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable running_debt_audit_logs
CREATE TABLE `running_debt_audit_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `account_id` INTEGER NULL,
    `entry_id` INTEGER NULL,
    `wallet_id` INTEGER NULL,
    `action` ENUM('ACCOUNT_CREATED', 'ACCOUNT_UPDATED', 'CHARGE_ADDED', 'PAYMENT_ADDED', 'ENTRY_REVERSED', 'ACCOUNT_ARCHIVED', 'ACCOUNT_DELETED_PERMANENT', 'ACCOUNT_RESTORED') NOT NULL,
    `previous_amount` DECIMAL(18, 2) NULL,
    `new_amount` DECIMAL(18, 2) NULL,
    `description` VARCHAR(500) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `running_debt_audit_logs_account_id_created_at_idx`(`account_id`, `created_at`),
    INDEX `running_debt_audit_logs_action_idx`(`action`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `running_debt_entries`
  ADD CONSTRAINT `running_debt_entries_account_id_fkey`
  FOREIGN KEY (`account_id`) REFERENCES `running_debt_accounts`(`id`)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `running_debt_entries`
  ADD CONSTRAINT `running_debt_entries_wallet_id_fkey`
  FOREIGN KEY (`wallet_id`) REFERENCES `wallets`(`id`)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `running_debt_entries`
  ADD CONSTRAINT `running_debt_entries_cash_transaction_id_fkey`
  FOREIGN KEY (`cash_transaction_id`) REFERENCES `cash_transactions`(`id`)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `running_debt_audit_logs`
  ADD CONSTRAINT `running_debt_audit_logs_account_id_fkey`
  FOREIGN KEY (`account_id`) REFERENCES `running_debt_accounts`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `running_debt_audit_logs`
  ADD CONSTRAINT `running_debt_audit_logs_wallet_id_fkey`
  FOREIGN KEY (`wallet_id`) REFERENCES `wallets`(`id`)
  ON DELETE RESTRICT ON UPDATE CASCADE;
