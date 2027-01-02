-- Module seeds now use stable text ids such as st-peloton. Existing uuid ids stay valid as text.
ALTER TABLE module_items ALTER COLUMN id DROP DEFAULT;
ALTER TABLE module_items ALTER COLUMN id TYPE text USING id::text;
