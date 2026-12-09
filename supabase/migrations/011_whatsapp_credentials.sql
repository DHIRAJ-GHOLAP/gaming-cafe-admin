-- ============================================================================
-- 011: WhatsApp Cloud API credentials (owner-only)
-- ============================================================================
-- Credentials are stored in their own table so staff clients never receive
-- the access token. Only the owner can read or write this row.
-- ============================================================================

CREATE TABLE IF NOT EXISTS whatsapp_credentials (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  phone_number_id TEXT,
  access_token TEXT,
  business_account_id TEXT,
  verify_token TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE whatsapp_credentials ENABLE ROW LEVEL SECURITY;

CREATE POLICY "whatsapp_credentials_select_owner" ON whatsapp_credentials
  FOR SELECT USING (public.is_owner());
CREATE POLICY "whatsapp_credentials_insert_owner" ON whatsapp_credentials
  FOR INSERT WITH CHECK (public.is_owner());
CREATE POLICY "whatsapp_credentials_update_owner" ON whatsapp_credentials
  FOR UPDATE USING (public.is_owner()) WITH CHECK (public.is_owner());
CREATE POLICY "whatsapp_credentials_delete_owner" ON whatsapp_credentials
  FOR DELETE USING (public.is_owner());
