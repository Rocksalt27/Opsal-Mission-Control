-- Split Grocery List and Meal Planning into separate live slots.
ALTER TYPE module_slot_id ADD VALUE IF NOT EXISTS 'meals';
