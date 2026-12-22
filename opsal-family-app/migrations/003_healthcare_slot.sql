-- Add the healthcare board slot to databases created before that module existed.
-- ADD VALUE must commit before any insert uses the new enum label.
ALTER TYPE module_slot_id ADD VALUE IF NOT EXISTS 'healthcare';
