-- Add-ons: optional extras (priced per unit) a customer can attach to a ready-made basket.
ALTER TYPE "ComponentKind" ADD VALUE IF NOT EXISTS 'ADDON';
