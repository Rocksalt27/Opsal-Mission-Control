-- Healthcare is fill phase 9. Phase 1 databases only allowed phases 1 through 8.
ALTER TABLE module_slots DROP CONSTRAINT IF EXISTS module_slots_suggested_fill_phase_check;
ALTER TABLE module_slots ADD CONSTRAINT module_slots_suggested_fill_phase_check
  CHECK (suggested_fill_phase IS NULL OR suggested_fill_phase BETWEEN 1 AND 9);
