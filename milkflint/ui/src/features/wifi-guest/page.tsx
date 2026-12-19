// Guest Wi-Fi networks, connected devices and access rules.
import { tr, trNodes } from '@/lib/i18n';
import { PlusIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, useCallback, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { SaveArea } from '@/components/save-area';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { usePoll } from '@/hooks/use-poll';
import { useWed } from '../tuning/use-wed';
import { WedNotice } from '../tuning/wed-notice';
import { loadAllGuests, loadGuest } from './api';
import { GUEST_IDS, type GuestId } from './guest';
import { KindChoice } from './kind';
import {
  blankNet,
  type Errors,
  type Kind,
  labelOf,
  type NetData,
  type NetForm,
  newForm,
  removal,
  saveWarnings,
  setsGuestLimit,
  toChanges,
  validate,
} from './model';
import { GuestOverview } from './overview';
import { NetworkSettings } from './settings';
import { ConnectedNow, WhatItGets } from './side';

export function GuestWifiPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadGuest);
  const [edit, setEdit] = useState<NetForm[]>();
  const [selected, setSelected] = useState<GuestId>();
  // what each network added here and not saved yet is for: its kinds stay shown to switch
  const [kinds, setKinds] = useState<Partial<Record<GuestId, Kind>>>({});
  const [adding, setAdding] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<NetData>();
  const [disableOffload, setDisableOffload] = useState(false);
  const wed = useWed();
  const reloadWed = wed.reload;
  const onApplied = useCallback(() => {
    setEdit(undefined);
    setDisableOffload(false);
    setKinds({});
    reload();
    reloadWed();
  }, [reload, reloadWed]);
  const { state, apply } = useApply(onApplied);
  // the devices on every guest network, in one look at the access points
  const anySaved = (data?.nets.length ?? 0) > 0;
  const guests = usePoll(() => (anySaved ? loadAllGuests() : Promise.resolve(undefined)), 5000, anySaved ? 'on' : 'off').data;

  const saved = data?.nets.map((n) => n.form) ?? [];
  const forms = edit ?? saved;
  const netOf = (f: NetForm): NetData | undefined =>
    data === undefined ? undefined : (data.nets.find((n) => n.id === f.id) ?? blankNet(f, data));
  const errorsOf = (f: NetForm): Errors => {
    const net = netOf(f);
    return data === undefined || net === undefined
      ? {}
      : validate(
          f,
          net,
          data,
          forms.filter((o) => o.id !== f.id),
        );
  };
  const changed = (f: NetForm): boolean => JSON.stringify(f) !== JSON.stringify(saved.find((s) => s.id === f.id));
  const dirty = edit !== undefined && (edit.length !== saved.length || edit.some(changed));
  const limitAsked = forms.some((f) =>
    setsGuestLimit(
      f,
      saved.find((s) => s.id === f.id),
    ),
  );
  const hasLimits = forms.some((f) => f.enabled && (f.downMbit !== '' || f.upMbit !== ''));
  const offloadConflict = !wed.on && wed.hardware && limitAsked && !disableOffload;
  const invalid =
    offloadConflict ||
    (limitAsked && wed.hasQueues === undefined) ||
    forms.some((f) => changed(f) && Object.keys(errorsOf(f)).length > 0);
  const current = forms.find((f) => f.id === selected) ?? forms[0];
  const currentNet = current === undefined ? undefined : netOf(current);
  const errors = current === undefined ? {} : errorsOf(current);
  const freeId = GUEST_IDS.find((id) => !forms.some((f) => f.id === id));
  const setUp = currentNet !== undefined && data?.nets.some((n) => n.id === currentNet.id) === true;

  const update = (f: NetForm): void => {
    setEdit(forms.map((o) => (o.id === f.id ? f : o)));
  };
  const add = (kind: Kind): void => {
    if (data === undefined || freeId === undefined) return;
    const f = newForm(freeId, kind, data, forms);
    setEdit([...forms, f].sort((a, b) => GUEST_IDS.indexOf(a.id) - GUEST_IDS.indexOf(b.id)));
    setKinds((k) => ({ ...k, [f.id]: kind }));
    setSelected(f.id);
    setAdding(false);
  };
  // a network not saved yet starts again from the other kind
  const switchKind = (f: NetForm, kind: Kind): void => {
    if (data === undefined) return;
    update(
      newForm(
        f.id,
        kind,
        data,
        forms.filter((o) => o.id !== f.id),
      ),
    );
    setKinds((k) => ({ ...k, [f.id]: kind }));
  };
  const remove = (): void => {
    if (current === undefined || currentNet === undefined) return;
    if (setUp) setConfirmRemove(currentNet);
    else {
      // not saved yet: it just goes
      const rest = forms.filter((f) => f.id !== current.id);
      setEdit(rest.length === saved.length && !rest.some(changed) ? undefined : rest);
    }
  };

  return (
    <>
      <PageHeader
        title={tr('Guest Wi-Fi')}
        description={tr('Create isolated Wi-Fi networks for visitors or smart home devices.')}
        actions={
          data !== undefined &&
          forms.length > 0 &&
          freeId !== undefined && (
            <Button
              variant="outline"
              onClick={() => {
                setAdding(true);
              }}
            >
              <PlusIcon />
              {tr('Add a guest network')}
            </Button>
          )
        }
      />
      <div className="flex flex-col gap-4">
        {wed.on && (
          <WedNotice title={tr('An old WED setting is blocking guest speed limits')} turningOff={limitAsked}>
            {limitAsked
              ? tr('Saving will turn off hardware flow offloading to enforce this limit.')
              : tr('Set a speed limit to clear the saved WED setting. This does not change guest isolation.')}
          </WedNotice>
        )}
        {!wed.on && wed.hardware && (limitAsked || hasLimits) && (
          <Alert variant="warning">
            <TriangleAlertIcon />
            <AlertDescription>
              {limitAsked && disableOffload
                ? tr('Saving will turn off hardware flow offloading to enforce this limit.')
                : tr('Hardware flow offloading bypasses guest speed limits. Software offloading can stay on.')}
              {offloadConflict && (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2 h-auto min-h-8 max-w-full py-1 whitespace-normal"
                  onClick={() => {
                    setDisableOffload(true);
                  }}
                >
                  {tr('Disable hardware offloading when I save')}
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}
        <ApplyStatus state={state} />
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || data === undefined ? (
          <FormSkeleton />
        ) : current === undefined || currentNet === undefined ? (
          <Card>
            <CardHeading
              title={tr('No guest network yet')}
              description={tr('Choose a starting configuration. You can edit it before saving and add more networks later.')}
            />
            <CardContent>
              <KindChoice label={tr('Network type')} onPick={add} />
            </CardContent>
          </Card>
        ) : (
          <>
            <GuestOverview
              forms={forms}
              saved={saved}
              radios={data.radios}
              guests={guests}
              selected={current.id}
              onSelect={setSelected}
            />
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
              <NetworkSettings
                key={current.id}
                form={current}
                net={currentNet}
                data={data}
                errors={errors}
                kind={setUp ? undefined : kinds[current.id]}
                setUp={setUp}
                busy={state.phase === 'applying'}
                onChange={update}
                onKind={(k) => {
                  switchKind(current, k);
                }}
                onRemove={remove}
              />
              <div className="flex flex-col gap-4">
                {setUp && <ConnectedNow guests={guests?.[current.id]} on={currentNet.form.enabled} />}
                <WhatItGets form={current} access={currentNet.access} others={forms.filter((f) => f.id !== current.id)} />
              </div>
            </div>
          </>
        )}
      </div>
      <SaveArea
        visible={dirty}
        busy={state.phase === 'applying'}
        invalid={invalid}
        warnings={(() => {
          const lines = data === undefined || edit === undefined ? [] : saveWarnings(forms, saved, data.radios);
          return lines.length === 0 ? [] : [...lines, tr('Your main network keeps running.')];
        })()}
        confirm={undefined}
        onSave={() => {
          if (data === undefined || invalid) return;
          const changes = forms.filter(changed).flatMap((f) => {
            const net = netOf(f);
            return net === undefined ? [] : toChanges(f, net, data);
          });
          const prepare = limitAsked && (wed.on || (wed.hardware && disableOffload));
          void apply([...(prepare ? wed.offChanges({ forShaping: true }) : []), ...changes]);
        }}
        onRevert={() => {
          setEdit(undefined);
          setDisableOffload(false);
          setKinds({});
        }}
      />
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr('Add a guest network')}</DialogTitle>
            <DialogDescription>
              {trNodes(
                'Guest devices can access the internet but cannot reach your main network or other guest networks. Each guest network shares airtime with the others on the same band. You can create up to {0} guest networks.',
                String(GUEST_IDS.length),
              )}
            </DialogDescription>
          </DialogHeader>
          <KindChoice label={tr('Network type')} onPick={add} />
        </DialogContent>
      </Dialog>
      <Dialog
        open={confirmRemove !== undefined}
        onOpenChange={(open) => {
          if (!open) setConfirmRemove(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {trNodes('Remove {0}?', confirmRemove === undefined ? tr('this network') : labelOf(confirmRemove.form))}
            </DialogTitle>
            <DialogDescription>
              {trNodes(
                'This removes the Wi-Fi network, interface, DHCP pool, firewall zone, rules and speed limit. To pause access and keep these settings, turn the network off.{0}',
                dirty ? ' ' + tr('Unsaved changes will also be lost.') : '',
              )}
            </DialogDescription>
          </DialogHeader>
          {confirmRemove !== undefined && Object.keys(confirmRemove.aps).length > 0 && (
            <Alert variant="warning">
              <TriangleAlertIcon />
              <AlertDescription>{tr('Devices on this network will disconnect. Your main Wi-Fi stays on.')}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => {
                setConfirmRemove(undefined);
              }}
            >
              {tr('Cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const net = confirmRemove;
                setConfirmRemove(undefined);
                if (net !== undefined) void apply(removal(net));
              }}
            >
              {tr('Remove')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
