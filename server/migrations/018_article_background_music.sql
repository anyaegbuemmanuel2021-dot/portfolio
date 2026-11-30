-- Generated article background music (original PCM WAV, stored with existing media provider).
ALTER TABLE articles ADD COLUMN IF NOT EXISTS music_url TEXT;
