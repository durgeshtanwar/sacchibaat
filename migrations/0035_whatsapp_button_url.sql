-- Dedicated WhatsApp Floating Button URL in Newsroom Settings
ALTER TABLE newsroom_settings ADD COLUMN whatsapp_button_url TEXT NOT NULL DEFAULT '';
