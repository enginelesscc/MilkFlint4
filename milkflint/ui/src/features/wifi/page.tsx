// Networks & radios: the country first (it decides what every band may do),
// then one card per band with its network (on air now, name, password,
// security, QR code) and its radio together, the Multi-Link (MLO) network
// across several bands, and the radar log that explains a 5 GHz band
// waiting to start. The driver's knobs (airtime, wake times,
// spatial reuse…) are on the Wi-Fi driver page under Advanced, which each
// band's card links to.
import { tr } from '@/lib/i18n';
import { WifiIcon, WifiOffIcon } from 'lucide-react';
import { type ReactElement, useCallback, useMemo, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { usePoll } from '@/hooks/use-poll';
import { getRegulatory } from '@/lib/api/wireless';
import { cn } from '@/lib/utils';
import { sixGhzSecurity } from './security';
import { BandCard } from './band-card';
import { CountryCard } from './country';
import { useWifiLive } from './live';
import { loadWifi } from './load';
import { MLO_MIN_LINKS, mloChanged, mloChanges, type MloForm, mloImpacts, mloRadiosNeeded, mloSaveErrors } from './mlo';
import { MloCard } from './mlo-card';
import {
  bandLabel,
  bandOrder,
  impactLines,
  networkChanged,
  networkChanges,
  networkImpacts,
  radarCheckSeconds,
  radarNote,
  type RadioForm,
  validateNetwork,
} from './model';
import { radioChoices } from './radio-limits';
import { RadarCard } from './radar';
import { SaveArea, type SaveConfirm } from '@/components/save-area';

const RADAR_CARD = 'wifi-radar';

/**
 * Every band is off (a fresh install starts so): say how to turn Wi-Fi on.
 * The button turns every band on here, with password protection for one left open, so
 * saving asks for a password first.
 */
function WifiOffNotice({ forms, onTurnOn }: { forms: readonly RadioForm[]; onTurnOn: () => void }): ReactElement {
  const turningOn = forms.every((f) => f.enabled);
  return (
    <Alert variant="info">
      <WifiOffIcon />
      <AlertTitle>{turningOn ? tr('Wi-Fi turns on when you save') : tr('Wi-Fi is off')}</AlertTitle>
      <AlertDescription className="gap-3">
        {turningOn ? (
          <p>{tr('Check the network name and password for each band before saving.')}</p>
        ) : (
          <>
            <p>{tr('All Wi-Fi networks are off. Turn on Wi-Fi, set a network name and password for each band, then save.')}</p>
            <Button size="sm" onClick={onTurnOn}>
              <WifiIcon />
              {tr('Turn on Wi-Fi')}
            </Button>
          </>
        )}
      </AlertDescription>
    </Alert>
  );
}

const loadNetworks = (): ReturnType<typeof loadWifi> => loadWifi('networks');

export function WifiPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadNetworks);
  const live = useWifiLive();
  const [edits, setEdits] = useState<Record<string, RadioForm>>({});
  // not set on every radio: the radios' own country, if known, is
  // filled in, so saving sets it everywhere (Discard leaves it as it is);
  // nothing when the radios have different ones
  const [countryEdit, setCountryEdit] = useState<string>();
  const [mloEdit, setMloEdit] = useState<MloForm>();
  const onApplied = useCallback(() => {
    setEdits({});
    setCountryEdit(undefined);
    setMloEdit(undefined);
    reload();
  }, [reload]);
  const { state, apply } = useApply(onApplied);

  const saved = useMemo(() => [...(data?.forms ?? [])].sort((a, b) => bandOrder(a.band) - bandOrder(b.band)), [data]);
  const forms = useMemo(() => saved.map((f) => edits[f.radio] ?? f), [saved, edits]);
  const country = countryEdit ?? (data === undefined ? '' : data.country === '' ? data.fill : data.country);
  const countryDirty = data !== undefined && country !== data.country;
  const rules = usePoll(() => (country === '' ? Promise.resolve(undefined) : getRegulatory(country)), 3_600_000, country).data
    ?.rules;
  const savedMlo = data?.mlo;
  const mlo = mloEdit ?? savedMlo;
  const mloDirty = mlo !== undefined && savedMlo !== undefined && mloChanged(mlo, savedMlo);
  // only once edited (M5): it never holds up saving the bands, nor shows errors nobody made
  const mloErrors = useMemo(
    () => (mlo === undefined || savedMlo === undefined ? {} : mloSaveErrors(mlo, savedMlo, forms, saved)),
    [mlo, savedMlo, forms, saved],
  );
  const dirty = countryDirty || mloDirty || forms.some((f, i) => networkChanged(f, saved[i]));
  const invalid =
    forms.some((f, i) => {
      const linked = mlo?.enabled === true && mlo.radios.includes(f.radio);
      if (!f.enabled && !linked) return false;
      if (!countryDirty && !networkChanged(f, saved[i]) && !(linked && mloDirty)) return false;
      return Object.keys(radioChoices(f, data?.options[f.radio], rules).errors).length > 0;
    }) ||
    forms.some((f, i) => networkChanged(f, saved[i]) && Object.keys(validateNetwork(f)).length > 0) ||
    Object.keys(mloErrors).length > 0;

  // what the save does to devices, said beside Save before it's pressed
  const bandImpacts = data === undefined ? [] : networkImpacts(forms, saved, countryDirty, data.options);
  const impacts =
    data === undefined || mlo === undefined || savedMlo === undefined
      ? bandImpacts
      : [...bandImpacts, ...mloImpacts(mlo, savedMlo, forms, saved, countryDirty, data.options, bandImpacts)];
  // the Multi-Link network on is Wi-Fi on too
  const allOff =
    forms.length > 0 &&
    forms.every((f) => !f.enabled) &&
    mlo?.enabled !== true &&
    (saved.some((f) => f.enabled) || savedMlo?.enabled === true);
  const warnings = impactLines(impacts, allOff);
  const turningOff = impacts.filter((im) => im.kind === 'off').map((im) => bandLabel(im.band));
  const confirm: SaveConfirm | undefined =
    turningOff.length === 0
      ? undefined
      : allOff
        ? {
            title: tr('Turn off Wi-Fi?'),
            description: tr(
              'Saving turns off Wi-Fi on every band and disconnects all wireless devices. Use an Ethernet cable to reconnect.',
            ),
            action: tr('Turn off Wi-Fi'),
          }
        : {
            title: tr('Turn off {0}?', turningOff.join(' ' + tr('and') + ' ')),
            description: tr(
              'Devices using {0} will disconnect. To reconnect, use another active band or Ethernet.',
              turningOff.join(' ' + tr('and') + ' '),
            ),
            action: tr('Turn off {0}', turningOff.join(' ' + tr('and') + ' ')),
          };

  const save = (): void => {
    if (data === undefined || mlo === undefined || invalid) return;
    // a band the Multi-Link network links keeps its radio on while its own network is off
    const needed = mloRadiosNeeded(mlo, forms);
    const changes = forms.flatMap((f, i) => {
      const before = saved[i];
      return before === undefined || !networkChanged(f, before) ? [] : networkChanges(f, before, needed.includes(f.radio));
    });
    if (countryDirty && country !== '') {
      for (const radio of data.radios) changes.push({ op: 'set', config: 'wireless', section: radio, values: { country } });
    }
    const mloWrites = mloChanges(mlo, data.mlo, forms);
    changes.push(...mloWrites);
    // the radios a changed Multi-Link network is on, before or after, restart with it
    const mloRestarts = mloWrites.length === 0 ? [] : [...data.mlo.radios, ...mlo.radios];
    // A radio that restarts on radar channels stays off for its radar check:
    // say so, as devices on it are gone for that long.
    const radarS = Math.max(
      0,
      ...forms.map((f, i) =>
        countryDirty || networkChanged(f, saved[i]) || mloRestarts.includes(f.radio)
          ? radarCheckSeconds(f, data.options[f.radio])
          : 0,
      ),
    );
    const note = radarNote(radarS);
    void apply(changes, note === undefined ? undefined : { note });
  };

  const set =
    (f: RadioForm) =>
    <K extends keyof RadioForm>(key: K, value: RadioForm[K]): void => {
      setEdits((e) => ({ ...e, [f.radio]: { ...(e[f.radio] ?? f), [key]: value } }));
    };
  // side by side once each card has room for its live readings and the QR code beside the fields
  const cols = forms.length >= 3 ? 'xl:grid-cols-2 2xl:grid-cols-3' : 'xl:grid-cols-2';

  return (
    <>
      <PageHeader
        title={tr('Networks & radios')}
        description={tr('Set the network name, security and radio options for each band.')}
      />
      <div className="flex flex-col gap-4">
        {data !== undefined && data.forms.length > 0 && data.forms.every((f) => !f.enabled) && !data.mlo.enabled && (
          <WifiOffNotice
            forms={forms}
            onTurnOn={() => {
              setEdits(
                Object.fromEntries(
                  forms.map((f) => [
                    f.radio,
                    {
                      ...f,
                      enabled: true,
                      ...(f.band === '6g' && (!sixGhzSecurity(f.encryption, f.cipher) || f.encryption === 'owe')
                        ? { encryption: 'sae', cipher: '' }
                        : f.encryption === 'none'
                          ? { encryption: 'sae-mixed', cipher: '' }
                          : {}),
                    },
                  ]),
                ),
              );
            }}
          />
        )}
        <ApplyStatus state={state} />
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading && data === undefined ? (
          <FormSkeleton />
        ) : (
          <>
            {/* the country first: it decides what every band below may do */}
            <CountryCard
              countries={data?.countries ?? []}
              value={country}
              saved={data?.country ?? ''}
              mixed={data?.mixed ?? []}
              radios={data?.radios ?? []}
              bandsHere={[...new Set(forms.map((f) => f.band))]}
              onChange={setCountryEdit}
            />
            {/* one card per band: its network, then its radio; side by side, rows lining up */}
            <div className={cn('grid gap-4', cols)}>
              {forms.map((f, i) => (
                <BandCard
                  key={f.radio}
                  form={f}
                  saved={saved[i] ?? f}
                  live={live?.find((b) => b.radio === f.radio)}
                  options={data?.options[f.radio]}
                  rules={rules}
                  onChange={set(f)}
                  onShowRadar={
                    f.band === '5g'
                      ? () => {
                          document.getElementById(RADAR_CARD)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }
                      : undefined
                  }
                />
              ))}
            </div>
            {/* any two bands can be its links */}
            {mlo !== undefined && savedMlo !== undefined && saved.length >= MLO_MIN_LINKS && (
              <MloCard
                mlo={mlo}
                saved={savedMlo}
                bands={forms}
                live={live}
                errors={mloErrors}
                onChange={(key, value) => {
                  setMloEdit((m) => ({ ...(m ?? savedMlo), [key]: value }));
                }}
              />
            )}
            <RadarCard id={RADAR_CARD} />
          </>
        )}
      </div>
      <SaveArea
        visible={dirty}
        busy={state.phase === 'applying'}
        invalid={invalid}
        warnings={warnings}
        confirm={confirm}
        onSave={save}
        onRevert={() => {
          setEdits({});
          setCountryEdit(data?.country);
          setMloEdit(undefined);
        }}
      />
    </>
  );
}
