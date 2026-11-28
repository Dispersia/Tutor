-- Smithing became Blacksmithing (docs/DESIGN.md §13.5.3). A talent row carries the
-- skill both in its own `skill_id` column and inside the `talent_id` string, so move
-- both or a chosen smithing talent is silently dropped on the next read.
UPDATE talents
SET talent_id = 'blacksmithing' || substr(talent_id, length('smithing') + 1)
WHERE talent_id LIKE 'smithing:%';

UPDATE talents SET skill_id = 'blacksmithing' WHERE skill_id = 'smithing';
