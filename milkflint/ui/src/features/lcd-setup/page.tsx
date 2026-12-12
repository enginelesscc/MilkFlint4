// Native MilkFlint settings for the upstream GL.iNet touchscreen controller.
import { tr } from '@/lib/i18n';
import { ChevronDownIcon, ChevronUpIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, useCallback, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { SaveBar } from '@/components/save-bar';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Switch } from '@/components/ui/switch';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { errorMessage } from '@/lib/utils';
import { loadLcd, reloadLcd } from './api';
import { movePage, pageOn, PANEL_PAGES, type LcdForm, toChanges, validateLcd, withPage } from './model';

const IDLE_OPTIONS: readonly { value: 'on' | 'blank'; label: string; title: string }[] = [
  {
    value: 'on',
    get label(): string {
      return tr('Clock stays on');
    },
    get title(): string {
      return tr('Leave the idle clock visible');
    },
  },
  {
    value: 'blank',
    get label(): string {
      return tr('Turn panel dark');
    },
    get title(): string {
      return tr('Switch off the backlight after inactivity');
    },
  },
];

export function LcdSetupPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadLcd);
  const [edit, setEdit] = useState<LcdForm>();
  const [reloadError, setReloadError] = useState<string>();
  const form = edit ?? data?.form;

  const onApplied = useCallback(() => {
    setEdit(undefined);
    void (async () => {
      try {
        setReloadError(undefined);
        await reloadLcd();
      } catch (err) {
        setReloadError(errorMessage(err));
      } finally {
        reload();
      }
    })();
  }, [reload]);
  const { state, apply } = useApply(onApplied);
  const set = <K extends keyof LcdForm>(key: K, value: LcdForm[K]): void => {
    setEdit((current) => {
      const base = current ?? data?.form;
      return base === undefined ? undefined : { ...base, [key]: value };
    });
  };
  const validation = form === undefined ? undefined : validateLcd(form);
  const dirty = edit !== undefined && data !== undefined && JSON.stringify(edit) !== JSON.stringify(data.form);

  return (
    <>
      <PageHeader title={tr('LCD Setup')} description={tr('Adjust the Flint 4 touchscreen, lock screen and sleep settings.')} />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={state} />
        {reloadError !== undefined && (
          <Alert variant="destructive">
            <TriangleAlertIcon />
            <AlertTitle>{tr('Panel settings were saved, but the controller did not restart')}</AlertTitle>
            <AlertDescription>{reloadError}</AlertDescription>
          </Alert>
        )}
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || form === undefined || data === undefined ? (
          <FormSkeleton />
        ) : (
          <div className="flex flex-col gap-6">
            {data.liveStatus === undefined ? (
              <Alert variant="warning">
                <TriangleAlertIcon />
                <AlertTitle>{tr('Panel status is unavailable')}</AlertTitle>
                <AlertDescription>
                  {tr(
                    'The controller may not be installed yet. Settings can still be edited and will take effect when the GL.iNet panel controller is available.',
                  )}
                </AlertDescription>
              </Alert>
            ) : !data.liveStatus.display_present ? (
              <Alert variant="warning">
                <TriangleAlertIcon />
                <AlertTitle>{tr('Touchscreen display not detected')}</AlertTitle>
                <AlertDescription>{tr('The DRM display device is missing. Check the Flint 4 panel drivers.')}</AlertDescription>
              </Alert>
            ) : (
              <Card>
                <CardContent className="pt-5">
                  <CardHeading
                    title={tr('Front panel')}
                    status={
                      data.liveStatus.service_running
                        ? tr('Display connected · controller running')
                        : tr('Display connected · controller stopped')
                    }
                  />
                </CardContent>
              </Card>
            )}

            <div className="grid gap-6 xl:grid-cols-2">
              <Card>
                <CardContent className="flex flex-col gap-1 pt-5">
                  <CardHeading
                    title={tr('Display behavior')}
                    description={tr('Set the brightness and choose when the display sleeps.')}
                  />
                  <Field
                    id="lcd-brightness"
                    label={tr('Brightness')}
                    {...explain(tr('Panel brightness as a percentage. The upstream controller supports 10–100%.'), [
                      'glinet_panel.panel.brightness',
                    ])}
                  >
                    <Input
                      id="lcd-brightness"
                      type="number"
                      min={10}
                      max={100}
                      className="w-28"
                      value={form.brightness}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        if (Number.isFinite(value)) set('brightness', value);
                      }}
                    />
                  </Field>
                  <Field
                    id="lcd-auto-lock"
                    label={tr('Idle after')}
                    {...explain(
                      tr('Minutes without a touchscreen tap before the panel enters its idle state. Range: 1–30 minutes.'),
                      ['glinet_panel.panel.auto_lock'],
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <Input
                        id="lcd-auto-lock"
                        type="number"
                        min={1}
                        max={30}
                        className="w-28"
                        value={form.autoLock}
                        onChange={(event) => {
                          const value = Number(event.target.value);
                          if (Number.isFinite(value)) set('autoLock', value);
                        }}
                      />
                      <span className="text-sm text-muted-foreground">{tr('minutes')}</span>
                    </div>
                  </Field>
                  <Field
                    id="lcd-idle-mode"
                    label={tr('Idle display')}
                    {...explain(tr('Choose whether the clock remains visible or the backlight turns off after the idle timer.'), [
                      'glinet_panel.panel.idle_mode',
                    ])}
                  >
                    <Segmented<'on' | 'blank'>
                      label={tr('Idle display')}
                      value={form.idleMode}
                      options={IDLE_OPTIONS}
                      onChange={(value) => {
                        set('idleMode', value);
                      }}
                    />
                  </Field>
                  <Field
                    id="lcd-background"
                    label={tr('Background pattern')}
                    {...explain(tr('Choose one of eight subtle background patterns, or use 0 for a plain black background.'), [
                      'glinet_panel.panel.background',
                    ])}
                  >
                    <Input
                      id="lcd-background"
                      type="number"
                      min={0}
                      max={8}
                      className="w-28"
                      value={form.background}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        if (Number.isFinite(value)) set('background', value);
                      }}
                    />
                  </Field>
                  <Field
                    id="lcd-opacity"
                    label={tr('List background opacity')}
                    {...explain(
                      tr(
                        'How much the panel background shows through behind lists. 100 is half opaque; remove the setting for a solid card.',
                      ),
                      ['glinet_panel.panel.list_opacity'],
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <Input
                        id="lcd-opacity"
                        type="number"
                        min={0}
                        max={100}
                        className="w-28"
                        value={form.listOpacity}
                        onChange={(event) => {
                          const value = Number(event.target.value);
                          if (Number.isFinite(value)) set('listOpacity', value);
                        }}
                      />
                      <span className="text-sm text-muted-foreground">%</span>
                    </div>
                  </Field>
                  <Field
                    id="lcd-scroll"
                    label={tr('Smooth scrolling')}
                    {...explain(tr('When enabled, lists follow a finger swipe. Turn this off for page-by-page scrolling.'), [
                      'glinet_panel.panel.scroll',
                    ])}
                  >
                    <Switch
                      id="lcd-scroll"
                      checked={form.scroll}
                      onCheckedChange={(value) => {
                        set('scroll', value);
                      }}
                    />
                  </Field>
                  <Field
                    id="lcd-tests"
                    label={tr('Developer pages')}
                    {...explain(
                      tr('Adds touch, font, and colour test screens to the physical panel. Leave this off for everyday use.'),
                      ['glinet_panel.panel.test_pages'],
                    )}
                  >
                    <Switch
                      id="lcd-tests"
                      checked={form.testPages}
                      onCheckedChange={(value) => {
                        set('testPages', value);
                      }}
                    />
                  </Field>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="flex flex-col gap-1 pt-5">
                  <CardHeading
                    title={tr('Touchscreen pages')}
                    description={tr('Choose which screens appear and their swipe order.')}
                  />
                  <Field
                    id="lcd-pages"
                    label={tr('Pages')}
                    {...explain(
                      tr(
                        'Wi-Fi QR codes may reveal network credentials to someone near the router. Wi-Fi switches and reboot are physical controls.',
                      ),
                      ['glinet_panel.panel.pages'],
                    )}
                  >
                    <ul className="flex w-full flex-col gap-1.5" aria-label={tr('Touchscreen pages')}>
                      {[...form.pages, ...PANEL_PAGES.map((page) => page.id).filter((id) => !form.pages.includes(id))].map(
                        (id) => {
                          const page = PANEL_PAGES.find((item) => item.id === id);
                          if (page === undefined) return null;
                          const enabled = pageOn(form, id);
                          const index = form.pages.indexOf(id);
                          return (
                            <li key={id} className="flex items-center gap-2 rounded-md border bg-card px-2.5 py-1.5">
                              <Switch
                                id={`lcd-page-${id}`}
                                checked={enabled}
                                aria-label={page.label}
                                onCheckedChange={(value) => {
                                  setEdit(withPage(form, id, value));
                                }}
                              />
                              <div className="min-w-0 flex-1">
                                <label htmlFor={`lcd-page-${id}`} className="text-sm font-medium">
                                  {page.label}
                                </label>
                                <p className="text-xs text-muted-foreground">{page.help}</p>
                              </div>
                              <div className="flex shrink-0 gap-0.5">
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="size-7"
                                  disabled={!enabled || index <= 0}
                                  aria-label={tr('Move {0} earlier', page.label)}
                                  onClick={() => {
                                    setEdit(movePage(form, id, -1));
                                  }}
                                >
                                  <ChevronUpIcon className="size-4" />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="size-7"
                                  disabled={!enabled || index < 0 || index >= form.pages.length - 1}
                                  aria-label={tr('Move {0} later', page.label)}
                                  onClick={() => {
                                    setEdit(movePage(form, id, 1));
                                  }}
                                >
                                  <ChevronDownIcon className="size-4" />
                                </Button>
                              </div>
                            </li>
                          );
                        },
                      )}
                    </ul>
                  </Field>
                  {form.pages.includes('weather') && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field
                        id="lcd-latitude"
                        label={tr('Weather latitude')}
                        {...explain('Latitude from −90 to 90. Weather is hidden when either coordinate is blank.', [
                          'glinet_panel.panel.latitude',
                        ])}
                      >
                        <Input
                          id="lcd-latitude"
                          inputMode="decimal"
                          placeholder={tr('e.g. 55.68')}
                          value={form.latitude}
                          onChange={(event) => {
                            set('latitude', event.target.value);
                          }}
                        />
                      </Field>
                      <Field
                        id="lcd-longitude"
                        label={tr('Weather longitude')}
                        {...explain(
                          tr('Longitude from −180 to 180. These coordinates are sent to the weather provider by the panel app.'),
                          ['glinet_panel.panel.longitude'],
                        )}
                      >
                        <Input
                          id="lcd-longitude"
                          inputMode="decimal"
                          placeholder={tr('e.g. 12.57')}
                          value={form.longitude}
                          onChange={(event) => {
                            set('longitude', event.target.value);
                          }}
                        />
                      </Field>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="xl:col-span-2">
                <CardContent className="flex flex-col gap-1 pt-5">
                  <CardHeading title={tr('Panel lock')} description={tr('Require a PIN to unlock the touchscreen.')} />
                  <Field
                    id="lcd-pin-enabled"
                    label={tr('Require a six-digit PIN')}
                    {...explain(
                      tr('The PIN is stored on the router and never shown back in MilkFlint. Enter a new PIN to replace it.'),
                      ['glinet_panel.panel.pin'],
                    )}
                  >
                    <Switch
                      id="lcd-pin-enabled"
                      checked={form.pinEnabled}
                      onCheckedChange={(value) => {
                        set('pinEnabled', value);
                      }}
                    />
                  </Field>
                  {form.pinEnabled && (
                    <Field
                      id="lcd-pin"
                      label={form.pinIsSet ? tr('Replace PIN (optional)') : tr('Six-digit PIN')}
                      {...explain(tr('The panel accepts exactly six digits. Leave blank to keep the current PIN.'), [
                        'glinet_panel.panel.pin',
                      ])}
                    >
                      <Input
                        id="lcd-pin"
                        type="password"
                        inputMode="numeric"
                        autoComplete="new-password"
                        maxLength={6}
                        pattern="[0-9]{6}"
                        className="w-40"
                        value={form.pinValue}
                        onChange={(event) => {
                          set('pinValue', event.target.value.replace(/\D/g, '').slice(0, 6));
                        }}
                      />
                    </Field>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}
        {validation !== undefined && form !== undefined && <p className="text-sm text-destructive">{validation}</p>}
      </div>

      <SaveBar
        visible={dirty}
        busy={state.phase === 'applying'}
        invalid={validation !== undefined}
        onSave={() => {
          if (form === undefined || data === undefined || validation !== undefined) return;
          void apply(toChanges(form, data.sections));
        }}
        onRevert={() => {
          setEdit(undefined);
        }}
      />
    </>
  );
}
