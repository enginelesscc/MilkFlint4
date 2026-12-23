// Themes: how the interface looks. The theme in use is the router's, so every
// device that opens the interface shows it; light or dark is each device's
// own. Built-in themes can be customised into your own, kept on the router.
// #/themes lists them; #/themes/new/<id> customises one (a built-in, or a
// copy of your own); #/themes/edit/<id> changes one of yours.
import { tr } from '@/lib/i18n';
import { errorMessage } from '@/lib/utils';
import { TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { Segmented } from '@/components/ui/segmented';
import type { ApplyState } from '@/hooks/use-apply';
import { useSubPath } from '@/lib/router';
import { deleteCustomTheme, type SchemeChoice, setTheme, setThemeId, useTheme, useThemes } from '@/lib/theme';
import type { Theme } from '@/theme/contract';
import { baseOf } from '@/theme/custom';
import { themes as builtIn } from '@/theme/themes';
import { type EditorSource, ThemeEditor } from './editor';
import { ThemeGrid } from './gallery';

/** What #/themes/new/<id> or #/themes/edit/<id> opens, if that theme exists. */
function sourceFor(path: string, view: ReturnType<typeof useThemes>): EditorSource | undefined {
  const [action, id] = path.split('/');
  const mine = view.custom.find((c) => c.saved.id === id)?.saved;
  if (action === 'edit' && mine !== undefined)
    return { id: mine.id, name: mine.name, base: baseOf(mine, builtIn), colors: mine.colors };
  if (action !== 'new') return undefined;
  if (mine !== undefined)
    return { name: tr('{0} copy', mine.name).slice(0, 40), base: baseOf(mine, builtIn), colors: structuredClone(mine.colors) };
  const theme = view.builtIn.find((t) => t.id === id);
  return theme === undefined
    ? undefined
    : { name: tr('My {0}', theme.name).slice(0, 40), base: theme, colors: { light: {}, dark: {} } };
}

function SchemePicker(): ReactElement {
  const { choice } = useTheme();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground" id="themes-scheme-label">
        {tr('On this device')}
      </span>
      <Segmented<SchemeChoice>
        label={tr('Light or dark on this device')}
        value={choice}
        options={[
          { value: 'light', label: tr('Light') },
          { value: 'system', label: tr('Match device') },
          { value: 'dark', label: tr('Dark') },
        ]}
        onChange={setTheme}
      />
    </div>
  );
}

export function ThemesPage(): ReactElement {
  const path = useSubPath();
  const view = useThemes();
  const [state, setState] = useState<ApplyState>({ phase: 'idle' });
  const busy = state.phase === 'applying';
  const source = path === '' ? undefined : sourceFor(path, view);

  const run = async (work: () => Promise<void>, note: string): Promise<void> => {
    setState({ phase: 'applying' });
    try {
      await work();
      setState({ phase: 'done', nothingChanged: false, note });
    } catch (e) {
      setState({ phase: 'failed', message: errorMessage(e) });
    }
  };
  const pick = (theme: Theme): void => {
    void run(() => setThemeId(theme.id), tr('{0} is in use.', theme.name));
  };

  if (source !== undefined) {
    return (
      <>
        <ThemeEditor
          // a new path is a new draft
          key={path}
          source={source}
          takenIds={view.custom.map((c) => c.saved.id)}
          onStatus={setState}
        />
        <ApplyStatus state={state} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={tr('Themes')}
        description={tr('The theme applies to all devices. Each device can use light or dark mode.')}
        actions={<SchemePicker />}
      />
      <div className="flex flex-col gap-8">
        {path !== '' && (
          <Note tone="warning" icon={<TriangleAlertIcon />}>
            {tr('That theme isn’t on this router any more, so here are the ones that are.')}
          </Note>
        )}
        <section aria-labelledby="themes-built-in" className="flex flex-col gap-3">
          <h2 id="themes-built-in" className="text-base font-semibold">
            {tr('Built in')}
          </h2>
          <ThemeGrid
            themes={view.builtIn}
            current={view.current}
            busy={busy}
            custom={false}
            actionsFor={(t) => ({
              onUse: () => {
                pick(t);
              },
              customise: `#/themes/new/${t.id}`,
            })}
          />
        </section>
        <section aria-labelledby="themes-yours" className="flex flex-col gap-3">
          <h2 id="themes-yours" className="text-base font-semibold">
            {tr('Your themes')}
          </h2>
          {view.custom.length === 0 ? (
            <p className="max-w-prose text-sm text-muted-foreground">
              {tr('No custom themes yet. Edit a theme above to save your own colours.')}
            </p>
          ) : (
            <ThemeGrid
              themes={view.custom.map((c) => c.theme)}
              current={view.current}
              busy={busy}
              custom
              actionsFor={(t) => ({
                onUse: () => {
                  pick(t);
                },
                customise: `#/themes/new/${t.id}`,
                edit: `#/themes/edit/${t.id}`,
                onDelete: () => {
                  void run(() => deleteCustomTheme(t.id), tr('Removed {0} from the router.', t.name));
                },
              })}
            />
          )}
        </section>
      </div>
      <ApplyStatus state={state} />
    </>
  );
}
