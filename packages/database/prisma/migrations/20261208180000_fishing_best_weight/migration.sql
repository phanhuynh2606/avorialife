ALTER TABLE "collection_entries"
ADD COLUMN "best_fish_weight_grams" INTEGER
CHECK ("best_fish_weight_grams" > 0);
