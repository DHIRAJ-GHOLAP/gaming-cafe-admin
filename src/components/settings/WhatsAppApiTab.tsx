'use client';

import { useState } from 'react';
import { MessageCircle, Save, Send } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { WhatsAppCredentials } from '@/types/database';

interface WhatsAppApiTabProps {
  credentials: WhatsAppCredentials;
  onChange: (next: WhatsAppCredentials) => void;
  onNotice: (msg: string, isError?: boolean) => void;
}

export function WhatsAppApiTab({
  credentials,
  onChange,
  onNotice,
}: WhatsAppApiTabProps) {
  const supabase = createClient();
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [showToken, setShowToken] = useState(false);

  const configured = Boolean(
    credentials.phone_number_id?.trim() && credentials.access_token?.trim()
  );

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const { data, error } = await supabase
      .from('whatsapp_credentials')
      .upsert({
        id: 1,
        phone_number_id: credentials.phone_number_id?.trim() || null,
        access_token: credentials.access_token?.trim() || null,
        business_account_id: credentials.business_account_id?.trim() || null,
        verify_token: credentials.verify_token?.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .select()
      .single<WhatsAppCredentials>();
    setSaving(false);

    if (error || !data) {
      onNotice(
        error?.message ||
          'Could not save WhatsApp credentials. Run migration 011_whatsapp_credentials.sql first.',
        true
      );
      return;
    }

    onChange(data);
    onNotice('WhatsApp credentials saved.');
  }

  async function handleTest() {
    const phone = testPhone.replace(/\D/g, '');
    if (phone.length < 10) {
      onNotice('Enter a phone number with at least 10 digits.', true);
      return;
    }
    setTesting(true);
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          message: 'Test message from the cafe admin app. WhatsApp is connected.',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        sent?: boolean;
        fallback?: boolean;
        error?: string;
      };
      if (data.sent) {
        onNotice('Test message sent on WhatsApp.');
      } else if (data.fallback) {
        onNotice(
          'No API credentials found. Save the Phone number ID and Access token first.',
          true
        );
      } else {
        onNotice(data.error || 'WhatsApp test failed.', true);
      }
    } catch {
      onNotice('Network error while sending the test message.', true);
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm uppercase tracking-wider text-zinc-300">
            <MessageCircle className="h-4 w-4 text-emerald-400" /> WhatsApp Cloud API
            Credentials
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4 max-w-2xl">
            <p className="text-xs text-zinc-500">
              Get these values from Meta Business Suite → WhatsApp → API Setup. Only
              the owner can see them. They are used for booking reminders and receipt
              sends.
            </p>

            <div className="space-y-1">
              <Label>Phone Number ID</Label>
              <Input
                placeholder="e.g. 123456789012345"
                value={credentials.phone_number_id ?? ''}
                onChange={(e) =>
                  onChange({ ...credentials, phone_number_id: e.target.value })
                }
              />
            </div>

            <div className="space-y-1">
              <Label>Access Token</Label>
              <div className="flex gap-2">
                <Input
                  type={showToken ? 'text' : 'password'}
                  placeholder="Permanent access token"
                  value={credentials.access_token ?? ''}
                  onChange={(e) =>
                    onChange({ ...credentials, access_token: e.target.value })
                  }
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowToken((v) => !v)}
                >
                  {showToken ? 'Hide' : 'Show'}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label>Business Account ID (optional)</Label>
                <Input
                  placeholder="WhatsApp Business Account ID"
                  value={credentials.business_account_id ?? ''}
                  onChange={(e) =>
                    onChange({ ...credentials, business_account_id: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Webhook Verify Token (optional)</Label>
                <Input
                  placeholder="Token you set in Meta webhooks"
                  value={credentials.verify_token ?? ''}
                  onChange={(e) =>
                    onChange({ ...credentials, verify_token: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={saving}>
                <Save className="h-4 w-4" />{' '}
                {saving ? 'Saving...' : 'Save Credentials'}
              </Button>
              <span className="text-xs text-zinc-500">
                {configured
                  ? `Saved · Phone ID ${credentials.phone_number_id}`
                  : 'Not configured yet'}
              </span>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm uppercase tracking-wider text-zinc-300">
            Send a Test Message
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-end gap-3 max-w-2xl">
            <div className="space-y-1 flex-1 min-w-[12rem]">
              <Label>Customer phone number</Label>
              <Input
                placeholder="10-digit mobile number"
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
              />
            </div>
            <Button type="button" disabled={testing} onClick={handleTest}>
              <Send className="h-4 w-4" /> {testing ? 'Sending...' : 'Send test'}
            </Button>
          </div>
          <p className="mt-3 text-xs text-zinc-500">
            Save the credentials before you test. If the Cloud API is off or the keys
            are missing, the app opens a wa.me link instead.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
