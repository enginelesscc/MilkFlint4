// Smart Queue's settings on the page: the line's speeds and its connection
// type first, then the less often changed ones under More settings. The
// expert ones (multi-queue, the upload's ACK filter and memory) are in the
// advanced sheet; the page still offers the ACK filter when the speeds call
// for it, and one CAKE when multi-queue can't run with what's set.
import { tr, trNodes } from '@/lib/i18n';
import { InfoIcon, TriangleAlertIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { Note } from '@/components/note';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { MoreSettings } from '@/components/more-settings';
import { ACK_FILTER_RATIO, suggestsAckFilter } from './ack-filter';
import {
  isPppoeDevice,
  type LatencyTarget,
  latencyTargets,
  type LinkGap,
  type LinkPreset,
  linkPresets,
  presetOverhead,
  type SqmData,
  type SqmErrors,
  type SqmForm,
} from './model';
import { linkUnasked, moreSummary } from './surface';

/** What the Connection type's choice has instead, when it's near a preset (./model.ts), for a queue on this device */
function gapText(gap: LinkGap, device: string): string {
  switch (gap) {
    case 'mpu':
      return tr('no smallest packet size');
    case 'ptm':
      return tr('no PTM');
    case 'overhead':
      return isPppoeDevice(device)
        ? tr('the internet port’s overhead, short on a PPPoE session')
        : tr('a PPPoE session’s overhead');
    case 'mechanism':
      return tr('tc’s size table instead of CAKE’s own');
  }
}

type Set = <K extends keyof SqmForm>(key: K, value: SqmForm[K]) => void;

function Speed({
  id,
  label,
  value,
  error,
  set,
}: {
  id: 'downloadMbit' | 'uploadMbit';
  label: string;
  value: string;
  error: string | undefined;
  set: Set;
}): ReactElement {
  const way = id === 'downloadMbit' ? 'download' : 'upload';
  return (
    <Field
      id={id}
      label={label}
      error={error}
      {...explain(
        tr(
          'Measure your connection with Smart Queue off. Start at about 90% of the measured speed. Reduce this value if latency still rises under load. This sets the SQM {0} rate in kbit/s.',
          tr(way),
        ),
        [`sqm.@queue.${way}`],
      )}
    >
      <div className="flex items-center gap-2">
        <Input
          id={id}
          inputMode="decimal"
          className="tabular"
          value={value}
          aria-invalid={error !== undefined}
          aria-describedby={`${id}-unit${error === undefined ? '' : ` ${id}-error`}`}
          onChange={(e) => {
            set(id, e.target.value.trim());
          }}
        />
        <span id={`${id}-unit`} className="shrink-0 text-sm text-muted-foreground">
          Mbit/s
        </span>
      </div>
    </Field>
  );
}

function ConnectionType({ form, data, set }: { form: SqmForm; data: SqmData; set: Set }): ReactElement {
  // OpenWrt's own queue comes without compensation: ask, rather than show that as chosen
  const ask = linkUnasked(data) && form.link === 'none';
  const near = form.link === 'custom' && data.form.link === 'custom' ? data.linkNear : undefined;
  return (
    <Field
      id="link"
      label={tr('Connection type')}
      hint={tr('Select the connection type so CAKE can account for packet overhead.')}
      status={
        ((!ask && form.link === 'none') || near !== undefined) && (
          <>
            {!ask && form.link === 'none' && (
              <span className="mt-1 block text-warning">
                {tr('Without overhead compensation, packets can queue in the modem and increase latency.')}
              </span>
            )}
            {near !== undefined && (
              <span className="mt-1 block text-warning">
                {trNodes(
                  '{0} with {1}. Select {2} again to apply the recommended values.',
                  linkPresets[near.preset].label,
                  near.gaps.map((g) => gapText(g, data.form.device)).join(', '),
                  linkPresets[near.preset].label,
                )}
              </span>
            )}
          </>
        )
      }
      why={
        <>
          {tr(
            'Framing and encapsulation add bytes to each packet. CAKE uses this information to calculate the actual bandwidth consumed. You can adjust the overhead and minimum packet size in Advanced under Line.',
          )}
        </>
      }
    >
      <Select
        value={ask ? '' : form.link}
        onValueChange={(v) => {
          set('link', v as LinkPreset | 'custom');
        }}
      >
        <SelectTrigger id="link">
          <SelectValue placeholder={tr('Choose your connection type')} />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(linkPresets).map(([key, p]) => (
            <SelectItem key={key} value={key}>
              {p.linklayer === 'none'
                ? tr('{0} (not recommended)', p.label)
                : tr('{0} · {1} bytes', p.label, presetOverhead(p, form.device))}
            </SelectItem>
          ))}
          {form.link === 'custom' && (
            <SelectItem value="custom">
              {data.linkNear === undefined
                ? tr('Custom settings in Advanced')
                : tr('Custom: near {0}', linkPresets[data.linkNear.preset].label)}
            </SelectItem>
          )}
        </SelectContent>
      </Select>
    </Field>
  );
}

function More({ form, data, set }: { form: SqmForm; data: SqmData; set: Set }): ReactElement {
  const unusual = moreSummary(form, data);
  const downloadsTinned = form.restoreDscp || data.squash.squash_ingress === '0';
  return (
    <MoreSettings summary={unusual.length > 0 ? unusual.join(' · ') : tr('Mode, latency target, fairness, interface')}>
      <Field
        id="mode"
        label={tr('Mode')}
        hint={
          form.prioritise
            ? tr('Give calls and games priority over large transfers.')
            : tr('Share bandwidth fairly across connections.')
        }
        why={
          form.prioritise
            ? downloadsTinned
              ? tr('Use DSCP marks to classify uploads and downloads with layer_cake.qos.')
              : tr(
                  'Use DSCP marks to classify uploads with layer_cake.qos. Enable Sort downloads by DSCP in Advanced to classify downloads too.',
                )
            : tr(
                'Share bandwidth between active connections with piece_of_cake.qos. This helps small transfers avoid long waits behind larger downloads.',
              )
        }
      >
        <Select
          value={form.prioritise ? 'layer' : 'simple'}
          onValueChange={(v) => {
            set('prioritise', v === 'layer');
          }}
        >
          <SelectTrigger id="mode">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="simple">{tr('Simple (piece_of_cake)')}</SelectItem>
            <SelectItem value="layer">{tr('Prioritise by traffic type (layer_cake)')}</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <Field
        id="latency"
        label={tr('Latency target')}
        hint={tr('Shorter delays can help calls and games when the connection is busy.')}
        why={tr(
          'Low reduces the time packets spend in the queue, which can slightly reduce peak speeds. This changes CAKE’s round-trip time setting in both directions.',
        )}
      >
        <Select
          value={form.latency}
          onValueChange={(v) => {
            set('latency', v as LatencyTarget | 'custom');
          }}
        >
          <SelectTrigger id="latency">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(latencyTargets).map(([key, t]) => (
              <SelectItem key={key} value={key}>
                {t.label}
              </SelectItem>
            ))}
            {form.latency === 'custom' && <SelectItem value="custom">{tr('Custom settings in Advanced')}</SelectItem>}
          </SelectContent>
        </Select>
      </Field>
      <Field
        id="perDevice"
        label={tr('Fair share per device')}
        hint={tr('Prevent a single device from using all available bandwidth.')}
        why={tr('CAKE uses the NAT table to identify devices. It shares downloads by destination and uploads by source.')}
      >
        <Switch
          id="perDevice"
          checked={form.perDevice}
          onCheckedChange={(v) => {
            set('perDevice', v);
          }}
        />
      </Field>
      <Field
        id="device"
        label={tr('Interface')}
        hint={
          data.pppoe === undefined
            ? tr('Apply traffic shaping to the internet (WAN) port.')
            : tr('Apply traffic shaping to the PPPoE interface ({0}).', data.pppoe)
        }
        why={
          data.pppoe === undefined
            ? tr('SQM creates a virtual interface for the download queue.')
            : tr('CAKE can inspect the IP traffic on the PPPoE interface. On the physical port it sees only PPPoE frames.')
        }
      >
        <Select
          value={form.device}
          onValueChange={(v) => {
            set('device', v);
          }}
        >
          <SelectTrigger id="device">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {/* the WAN's device even while a PPPoE session's is down */}
            {[...new Set([form.device, ...(data.wanDevice === undefined ? [] : [data.wanDevice]), ...data.devices])].map((d) => (
              <SelectItem key={d} value={d}>
                {d}
                {d === data.wanDevice && ' (WAN)'}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </MoreSettings>
  );
}

export function SettingsCard({
  form,
  data,
  errors,
  set,
}: {
  form: SqmForm;
  data: SqmData;
  errors: SqmErrors;
  set: Set;
}): ReactElement {
  const ackChanged = form.ackFilter !== data.form.ackFilter;
  const suggestAck = form.enabled && form.ackFilter === 'off' && suggestsAckFilter(form.downloadMbit, form.uploadMbit);
  return (
    <Card>
      <CardHeading
        title={tr('Your line')}
        description={tr(
          'Start with 90% of the speeds you measured with Smart Queue off. Enter 0 to leave one direction unlimited.',
        )}
      />
      <CardContent>
        <div className="divide-y">
          <Speed id="downloadMbit" label={tr('Download speed')} value={form.downloadMbit} error={errors.downloadMbit} set={set} />
          <Speed id="uploadMbit" label={tr('Upload speed')} value={form.uploadMbit} error={errors.uploadMbit} set={set} />
          {errors.multiQueue !== undefined && (
            <Note
              tone="destructive"
              icon={<TriangleAlertIcon />}
              title={tr('Multi-queue is incompatible with this setting')}
              className="py-3.5"
            >
              <div className="flex flex-col items-start gap-2">
                <span>{errors.multiQueue}</span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    set('multiQueue', 'off');
                  }}
                >
                  {tr('Use one CAKE')}
                </Button>
              </div>
            </Note>
          )}
          {(suggestAck || ackChanged) && (
            <Note
              tone="info"
              icon={<InfoIcon />}
              title={ackChanged ? tr('Saving will enable the upload ACK filter') : tr('Reduce upload traffic with ACK filtering')}
              className="py-3.5"
            >
              {ackChanged ? (
                tr('You can change this later in Advanced under Upload.')
              ) : (
                <div className="flex flex-col items-start gap-2">
                  <span>
                    {trNodes(
                      'Your download is over {0} times your upload speed. TCP acknowledgements from downloads can fill the upload queue. CAKE can free up space by removing redundant acknowledgements.',
                      ACK_FILTER_RATIO,
                    )}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      set('ackFilter', 'on');
                    }}
                  >
                    {tr('Enable ACK filtering')}
                  </Button>
                </div>
              )}
            </Note>
          )}
          <ConnectionType form={form} data={data} set={set} />
        </div>
        <More form={form} data={data} set={set} />
      </CardContent>
    </Card>
  );
}
