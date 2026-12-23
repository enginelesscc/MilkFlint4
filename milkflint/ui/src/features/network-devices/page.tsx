// Interfaces & Devices: native management of OpenWrt logical interfaces and
// kernel/UCI devices (MAC address overrides, MTU, VLANs, bridges, up/down/renew).
import { tr, trNodes } from '@/lib/i18n';
import { PencilIcon, PlusIcon, RefreshCwIcon, Trash2Icon } from 'lucide-react';
import { type ReactElement, useCallback, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { PageHeader } from '@/components/layout/page-header';
import { Answer, AnswerCell, Figure, GoLink } from '@/components/page-kit';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TabPanel, Tabs } from '@/components/ui/tabs';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { formatBytes, formatDuration } from '@/lib/format';
import { href, tabFrom, tabHref, useSubPath } from '@/lib/router';
import { errorMessage } from '@/lib/utils';
import { loadNetworkDevicesData, type NetIfaceOp, runInterfaceAction } from './api';
import { DeviceDialog } from './device-dialog';
import { InterfaceDialog } from './interface-dialog';
import {
  deleteDeviceChanges,
  deleteInterfaceChanges,
  type DeviceDraft,
  deviceDraftFromRow,
  deviceKindLabel,
  type DeviceRow,
  deviceToChanges,
  type InterfaceDraft,
  interfaceDraftFromRow,
  type InterfaceRow,
  interfaceToChanges,
  mergeDevices,
  mergeInterfaces,
  NETDEV_TABS,
  type NetDevTab,
  newDeviceDraft,
  newInterfaceDraft,
} from './model';

type ConfirmTarget =
  | { kind: 'delete-device'; row: DeviceRow }
  | { kind: 'delete-interface'; row: InterfaceRow }
  | { kind: 'iface-down'; name: string };

export function NetworkDevicesPage(): ReactElement {
  const sub = useSubPath();
  const tab: NetDevTab = tabFrom(sub, NETDEV_TABS, 'devices');
  const { data, error, loading, reload } = useLoad(loadNetworkDevicesData);
  const [devDraft, setDevDraft] = useState<DeviceDraft>();
  const [ifaceDraft, setIfaceDraft] = useState<InterfaceDraft>();
  const [confirm, setConfirm] = useState<ConfirmTarget>();
  const [actionBusy, setActionBusy] = useState<string>();
  const [actionErr, setActionErr] = useState<string>();

  const onApplied = useCallback(() => {
    setDevDraft(undefined);
    setIfaceDraft(undefined);
    setConfirm(undefined);
    reload();
  }, [reload]);

  const { state, apply } = useApply(onApplied);
  const applying = state.phase === 'applying';

  const devices = data === undefined ? [] : mergeDevices(data.sections, data.devices);
  const interfaces = data === undefined ? [] : mergeInterfaces(data.sections, data.interfaces);
  const existingDeviceNames = new Set(devices.map((d) => d.name));
  const existingIfaceNames = new Set(interfaces.map((i) => i.name));
  const deviceChoices = devices.map((d) => d.name);

  const runIfaceOp = async (name: string, op: NetIfaceOp): Promise<void> => {
    setActionBusy(`${name}:${op}`);
    setActionErr(undefined);
    try {
      await runInterfaceAction(name, op);
      reload();
    } catch (err) {
      setActionErr(errorMessage(err));
    } finally {
      setActionBusy(undefined);
    }
  };

  const saveDevice = (): void => {
    if (devDraft === undefined || data === undefined) return;
    const existing =
      devDraft.uciSection === undefined ? undefined : data.sections.find((s) => s['.name'] === devDraft.uciSection);
    void apply(deviceToChanges(devDraft, existing));
  };

  const saveInterface = (): void => {
    if (ifaceDraft === undefined || data === undefined) return;
    const existing = ifaceDraft.isNew
      ? undefined
      : data.sections.find((s) => s['.type'] === 'interface' && s['.name'] === ifaceDraft.name);
    void apply(interfaceToChanges(ifaceDraft, existing));
  };

  const confirmAction = (): void => {
    if (confirm === undefined) return;
    if (confirm.kind === 'delete-device' && confirm.row.uciSection !== undefined) {
      void apply(deleteDeviceChanges(confirm.row.uciSection));
      return;
    }
    if (confirm.kind === 'delete-interface') {
      void apply(deleteInterfaceChanges(confirm.row.name));
      return;
    }
    if (confirm.kind === 'iface-down') {
      const target = confirm.name;
      setConfirm(undefined);
      void runIfaceOp(target, 'down');
    }
  };

  const editingLiveMac = devDraft === undefined ? undefined : devices.find((d) => d.name === devDraft.name)?.liveMac;

  const upIfaces = interfaces.filter((i) => i.up).length;
  const macOverrides = devices.filter((d) => d.configuredMac !== '').length;

  return (
    <>
      <PageHeader
        title={tr('Interfaces & devices')}
        description={tr('Manage network interfaces, ports, bridges, VLANs, MAC addresses and MTU.')}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={loading || data === undefined}
              onClick={() => {
                if (tab === 'devices') setDevDraft(newDeviceDraft());
                else setIfaceDraft(newInterfaceDraft());
              }}
            >
              <PlusIcon />
              {tab === 'devices' ? tr('Add device') : tr('Add interface')}
            </Button>
          </div>
        }
      />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={state} />
        {actionErr !== undefined && (
          <LoadError
            error={actionErr}
            retry={() => {
              setActionErr(undefined);
              reload();
            }}
          />
        )}
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || data === undefined ? (
          <FormSkeleton />
        ) : (
          <>
            <Answer columns={3} label={tr('Network overview')}>
              <AnswerCell
                title={tr('Interfaces up')}
                value={
                  <Figure>
                    {upIfaces} / {interfaces.length}
                  </Figure>
                }
                action={<GoLink href={href('internet')}>{tr('WAN settings')}</GoLink>}
              >
                {tr('Live logical interfaces managed by netifd.')}
              </AnswerCell>
              <AnswerCell
                title={tr('Active devices')}
                value={<Figure>{devices.length}</Figure>}
                action={<GoLink href={href('lan')}>LAN &amp; DHCP</GoLink>}
              >
                {tr('Ethernet ports, switch ports, bridges, and VLAN devices.')}
              </AnswerCell>
              <AnswerCell title={tr('MAC overrides')} value={<Figure>{macOverrides}</Figure>}>
                {macOverrides === 0 ? tr('All devices using factory MAC addresses.') : tr('Devices carrying a custom UCI MAC.')}
              </AnswerCell>
            </Answer>

            <Tabs
              label={tr('Interfaces and devices')}
              prefix="netdev"
              items={NETDEV_TABS}
              value={tab}
              onChange={(next) => {
                window.location.hash = tabHref('network-devices', next, 'devices');
              }}
            />

            <TabPanel prefix="netdev" id="devices" value={tab}>
              <Card className="pb-0">
                <CardHeading
                  title={tr('Network devices')}
                  description={tr('Configure MAC address overrides, MTU, IPv6, bridges, and 802.1q VLANs.')}
                />
                <CardContent className="border-t p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{tr('Device')}</TableHead>
                        <TableHead>{tr('Link')}</TableHead>
                        <TableHead>{tr('MAC address')}</TableHead>
                        <TableHead>MTU</TableHead>
                        <TableHead>{tr('Traffic (RX / TX)')}</TableHead>
                        <TableHead className="text-right">{tr('Actions')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {devices.map((row) => (
                        <TableRow key={row.name}>
                          <TableCell>
                            <div className="flex flex-col gap-0.5">
                              <span className="font-mono text-sm font-medium">{row.name}</span>
                              <span className="text-xs text-muted-foreground">
                                {deviceKindLabel(row.uciType)}
                                {row.ports.length > 0 ? ` · ${row.ports.join(', ')}` : ''}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            {row.up ? (
                              <Badge variant="success">{row.speed ?? tr('Up')}</Badge>
                            ) : row.livePresent ? (
                              <Badge variant="outline">{tr('Down')}</Badge>
                            ) : (
                              <Badge variant="secondary">{tr('Configured')}</Badge>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
                              <span>{row.configuredMac !== '' ? row.configuredMac : (row.liveMac ?? '—')}</span>
                              {row.configuredMac !== '' && <Badge variant="secondary">{tr('Custom')}</Badge>}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs tabular">{row.mtu !== '' ? row.mtu : tr('Default')}</TableCell>
                          <TableCell className="text-xs text-muted-foreground tabular">
                            {row.livePresent ? `${formatBytes(row.rxBytes)} / ${formatBytes(row.txBytes)}` : '—'}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setDevDraft(deviceDraftFromRow(row));
                                }}
                              >
                                <PencilIcon className="size-3.5" />
                                {tr('Configure')}
                              </Button>
                              {row.uciSection !== undefined && row.uciType !== 'bridge' && row.name !== 'br-lan' && (
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  aria-label={tr('Delete {0}', row.name)}
                                  onClick={() => {
                                    setConfirm({ kind: 'delete-device', row });
                                  }}
                                >
                                  <Trash2Icon className="size-3.5" />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabPanel>

            <TabPanel prefix="netdev" id="interfaces" value={tab}>
              <Card className="pb-0">
                <CardHeading
                  title={tr('Logical interfaces')}
                  description={tr('Set the protocol and device for each interface. Start, stop or restart an interface here.')}
                />
                <CardContent className="border-t p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{tr('Interface')}</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>{tr('Protocol & device')}</TableHead>
                        <TableHead>{tr('Addresses')}</TableHead>
                        <TableHead className="text-right">{tr('Actions')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {interfaces.map((row) => (
                        <TableRow key={row.name}>
                          <TableCell>
                            <div className="flex flex-col gap-0.5">
                              <span className="font-mono text-sm font-medium">{row.name}</span>
                              {row.uptime !== undefined && row.up && (
                                <span className="text-xs text-muted-foreground tabular">
                                  {trNodes('Up {0}', formatDuration(row.uptime))}
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            {row.up ? (
                              <Badge variant="success">{tr('Up')}</Badge>
                            ) : row.pending ? (
                              <Badge variant="warning">{tr('Connecting')}</Badge>
                            ) : (
                              <Badge variant="outline">{tr('Down')}</Badge>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col gap-0.5 text-xs">
                              <span>{row.proto}</span>
                              {row.device !== '' && <span className="font-mono text-muted-foreground">{row.device}</span>}
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {row.addresses.length === 0 ? (
                              <span className="text-muted-foreground">—</span>
                            ) : (
                              <div className="flex flex-col gap-0.5">
                                {row.addresses.map((a) => (
                                  <span key={a}>{a}</span>
                                ))}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1">
                              {row.name !== 'loopback' && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={actionBusy !== undefined}
                                  onClick={() => {
                                    void runIfaceOp(row.name, 'restart');
                                  }}
                                >
                                  <RefreshCwIcon
                                    className={actionBusy === `${row.name}:restart` ? 'size-3.5 animate-spin' : 'size-3.5'}
                                  />
                                  {actionBusy === `${row.name}:restart` ? tr('Restarting…') : tr('Restart')}
                                </Button>
                              )}
                              {row.name !== 'loopback' && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={actionBusy !== undefined}
                                  onClick={() => {
                                    if (row.up && (row.name === 'lan' || row.name === 'wan')) {
                                      setConfirm({ kind: 'iface-down', name: row.name });
                                    } else {
                                      void runIfaceOp(row.name, row.up ? 'down' : 'up');
                                    }
                                  }}
                                >
                                  {actionBusy === `${row.name}:${row.up ? 'down' : 'up'}`
                                    ? tr('Applying…')
                                    : row.up
                                      ? tr('Stop')
                                      : tr('Start')}
                                </Button>
                              )}
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setIfaceDraft(interfaceDraftFromRow(row));
                                }}
                              >
                                <PencilIcon className="size-3.5" />
                                {tr('Edit')}
                              </Button>
                              {!row.protected && (
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  aria-label={tr('Delete {0}', row.name)}
                                  onClick={() => {
                                    setConfirm({ kind: 'delete-interface', row });
                                  }}
                                >
                                  <Trash2Icon className="size-3.5" />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabPanel>
          </>
        )}
      </div>

      <DeviceDialog
        draft={devDraft}
        existingNames={existingDeviceNames}
        deviceNames={deviceChoices}
        liveMac={editingLiveMac}
        busy={applying}
        onChange={setDevDraft}
        onClose={() => {
          setDevDraft(undefined);
        }}
        onSave={saveDevice}
      />

      <InterfaceDialog
        draft={ifaceDraft}
        existingNames={existingIfaceNames}
        deviceNames={deviceChoices}
        busy={applying}
        onChange={setIfaceDraft}
        onClose={() => {
          setIfaceDraft(undefined);
        }}
        onSave={saveInterface}
      />

      <Dialog
        open={confirm !== undefined}
        onOpenChange={(open) => {
          if (!open && !applying) setConfirm(undefined);
        }}
      >
        {confirm !== undefined && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {confirm.kind === 'delete-device'
                  ? tr('Delete device {0}?', confirm.row.name)
                  : confirm.kind === 'delete-interface'
                    ? tr('Delete interface {0}?', confirm.row.name)
                    : tr('Stop {0} interface?', confirm.name)}
              </DialogTitle>
              <DialogDescription>
                {confirm.kind === 'iface-down'
                  ? tr('Stopping "{0}" can cut internet access or disconnect this browser from the router.', confirm.name)
                  : tr('This removes the UCI configuration section immediately when applied.')}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setConfirm(undefined);
                }}
              >
                {tr('Cancel')}
              </Button>
              <Button type="button" variant="destructive" disabled={applying} onClick={confirmAction}>
                {confirm.kind === 'iface-down' ? tr('Stop interface') : tr('Delete')}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
