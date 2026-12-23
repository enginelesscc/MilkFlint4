import { tr } from '@/lib/i18n';
import { BellRingIcon, CheckCircle2Icon, CircleAlertIcon, SendIcon } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useLoad } from '@/hooks/use-load';
import { errorMessage } from '@/lib/utils';
import { getNotificationSettings, saveNotificationSettings, sendTestNotification, type NotificationSettings } from './api';

interface Form extends Omit<NotificationSettings, 'token_set'> {
  token: string;
  token_set: boolean;
  clear_token: boolean;
}

const empty: Form = {
  enabled: false,
  server: 'https://ntfy.sh',
  topic: '',
  token: '',
  token_set: false,
  clear_token: false,
  new_device: true,
  interface_down: true,
};

function fromSettings(settings: NotificationSettings): Form {
  return { ...settings, token: '', clear_token: false };
}

export function NotificationsPage(): ReactElement {
  const loadedSettings = useLoad(getNotificationSettings);
  const [edit, setEdit] = useState<Form>();
  const saved = loadedSettings.data === undefined ? empty : fromSettings(loadedSettings.data);
  const form = edit ?? saved;
  const dirty = edit !== undefined && JSON.stringify(form) !== JSON.stringify(saved);
  const server = form.server.trim();
  const topic = form.topic.trim();
  const validServer =
    URL.canParse(server) && /^https?:\/\/[A-Za-z0-9.-]+(:[0-9]+)?(\/[A-Za-z0-9._~!$&'()*+,;=:@%-]*)?$/.test(server);
  const validTopic = /^[A-Za-z0-9_-]{1,128}$/.test(topic);
  const needsToken = form.token_set && !form.clear_token && form.token.trim() === '' && server !== saved.server;
  const canSend = validServer && validTopic && !needsToken;
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string }>();

  const update = <K extends keyof Form>(key: K, value: Form[K]): void => {
    setEdit((current) => ({ ...(current ?? form), [key]: value }));
    setResult(undefined);
  };

  const connection = () => {
    const token = form.clear_token ? '' : form.token.trim();
    const replace = form.clear_token || token !== '';
    if (needsToken) throw new Error(tr('Enter a token for the new server or remove the saved token.'));
    return { server, topic, token, token_set: replace };
  };

  const save = async (): Promise<void> => {
    setSaving(true);
    setResult(undefined);
    try {
      await saveNotificationSettings({
        enabled: form.enabled,
        ...connection(),
        new_device: form.new_device,
        interface_down: form.interface_down,
      });
      setEdit(undefined);
      loadedSettings.reload();
      setResult({ ok: true, text: tr('Notification settings saved.') });
    } catch (error) {
      setResult({ ok: false, text: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  const test = async (): Promise<void> => {
    setTesting(true);
    setResult(undefined);
    try {
      await sendTestNotification(connection());
      setResult({ ok: true, text: tr('Test notification sent.') });
    } catch (error) {
      setResult({ ok: false, text: errorMessage(error) });
    } finally {
      setTesting(false);
    }
  };

  if (loadedSettings.loading) return <FormSkeleton />;
  if (loadedSettings.error !== undefined) return <LoadError error={loadedSettings.error} retry={loadedSettings.reload} />;

  return (
    <fieldset disabled={saving || testing} className="flex min-w-0 flex-col gap-5">
      <PageHeader
        title={tr('Notifications')}
        description={tr('Send selected router events to an ntfy server you control or trust.')}
        actions={
          <Button
            variant="outline"
            disabled={testing || saving || !canSend}
            onClick={() => {
              void test();
            }}
          >
            <SendIcon />
            {tr('Send test')}
          </Button>
        }
      />
      <Card>
        <CardHeading title={tr('ntfy connection')} status={tr('The router never sends saved tokens back to this page.')} />
        <CardContent className="flex flex-col gap-5 pt-4">
          <Field
            id="notifications-enabled"
            label={tr('Send event notifications')}
            hint={tr('You can send a test even when notifications are off.')}
          >
            <Switch
              id="notifications-enabled"
              checked={form.enabled}
              onCheckedChange={(checked) => {
                update('enabled', checked);
              }}
            />
          </Field>
          <Field
            id="notifications-server"
            label={tr('ntfy server URL')}
            error={validServer ? undefined : tr('Enter an HTTP or HTTPS address without a topic, query or fragment.')}
            hint={tr('Enter https://ntfy.sh or your own server address. Put the topic in the next field.')}
          >
            <Input
              id="notifications-server"
              value={form.server}
              autoComplete="url"
              placeholder="https://ntfy.sh"
              onChange={(event) => {
                update('server', event.target.value);
              }}
            />
          </Field>
          <Field
            id="notifications-topic"
            label={tr('Topic')}
            error={
              validTopic || (!form.enabled && topic === '')
                ? undefined
                : tr('Use 1 to 128 letters, digits, hyphens or underscores.')
            }
            hint={tr('Choose a name that’s hard to guess. Anyone who knows the name of a public topic can read its messages.')}
          >
            <Input
              id="notifications-topic"
              value={form.topic}
              autoComplete="off"
              spellCheck={false}
              placeholder="my-private-router-topic"
              onChange={(event) => {
                update('topic', event.target.value);
              }}
            />
          </Field>
          <Field
            id="notifications-token"
            label={tr('Access token')}
            error={needsToken ? tr('Enter a token for the new server or remove the saved token.') : undefined}
            hint={
              form.token_set
                ? tr(
                    'Leave this blank to keep the saved token for this server. If you change servers, enter a new token or remove the saved one.',
                  )
                : tr('Enter a token if your server requires one.')
            }
          >
            <Input
              id="notifications-token"
              type="password"
              disabled={form.clear_token}
              value={form.token}
              autoComplete="new-password"
              placeholder={form.token_set ? tr('Saved on router') : tr('Optional bearer token')}
              onChange={(event) => {
                update('token', event.target.value);
              }}
            />
          </Field>
          {form.token_set && (
            <Field
              id="notifications-clear-token"
              label={tr('Remove the saved token')}
              hint={tr('Use this if you changed to a public topic or revoked the token.')}
            >
              <Switch
                id="notifications-clear-token"
                checked={form.clear_token}
                onCheckedChange={(checked) => {
                  update('clear_token', checked);
                }}
              />
            </Field>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeading title={tr('Events')} status={tr('Choose which events trigger a notification.')} />
        <CardContent className="flex flex-col gap-5 pt-4">
          <Field
            id="notifications-new-device"
            label={tr('A device gets a new DHCP lease')}
            hint={tr('Sends its hostname, local IP address, and MAC address to your ntfy server. Lease renewals are not sent.')}
          >
            <Switch
              id="notifications-new-device"
              checked={form.new_device}
              onCheckedChange={(checked) => {
                update('new_device', checked);
              }}
            />
          </Field>
          <Field
            id="notifications-interface-down"
            label={tr('A network interface goes down')}
            hint={tr('Sends the interface name. Planned restarts can also generate this event.')}
          >
            <Switch
              id="notifications-interface-down"
              checked={form.interface_down}
              onCheckedChange={(checked) => {
                update('interface_down', checked);
              }}
            />
          </Field>
          <Note tone="info" icon={<BellRingIcon />}>
            {tr('You can test these settings before you save them. Use HTTPS to protect your token.')}
          </Note>
          {result !== undefined && (
            <Note tone={result.ok ? 'success' : 'warning'} icon={result.ok ? <CheckCircle2Icon /> : <CircleAlertIcon />}>
              {result.text}
            </Note>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={saving || testing || !dirty || !validServer || needsToken || (form.enabled && !validTopic)}
              onClick={() => {
                void save();
              }}
            >
              {saving ? tr('Saving…') : tr('Save notifications')}
            </Button>
          </div>
        </CardContent>
      </Card>
    </fieldset>
  );
}
