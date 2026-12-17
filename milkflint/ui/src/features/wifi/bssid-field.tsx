import type { ReactElement } from 'react';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { tr } from '@/lib/i18n';

export function BssidField({
  id,
  section,
  band,
  value,
  error,
  onChange,
}: {
  id: string;
  section: string;
  band?: string;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
}): ReactElement {
  return (
    <Field
      id={id}
      label={band === undefined ? tr('Custom BSSID (MAC)') : tr('BSSID for {0}', band)}
      error={error}
      {...explain(
        tr(
          'Leave blank for automatic assignment. A custom BSSID must be unique and match the last five bytes of this band’s factory MAC address. The router ignores unsupported addresses.',
        ),
        [`${section}.macaddr`],
      )}
    >
      <div className="flex flex-wrap gap-2">
        <Input
          id={id}
          className="max-w-52 font-mono"
          autoComplete="off"
          spellCheck={false}
          placeholder={tr('Automatic')}
          value={value}
          aria-invalid={error !== undefined}
          onChange={(e) => {
            onChange(e.target.value);
          }}
        />
        {value !== '' && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              onChange('');
            }}
          >
            {tr('Reset')}
          </Button>
        )}
      </div>
    </Field>
  );
}
