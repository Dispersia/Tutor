-- Combat drill history (docs/DESIGN.md §13.5). A fight logs every drill it served
-- and how it was answered, so the end screen can show a review list and the next
-- drill never repeats a card already seen this fight. Reset with the encounter.

ALTER TABLE encounters ADD COLUMN history_json TEXT NOT NULL DEFAULT '[]';
