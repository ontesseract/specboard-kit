import { useEffect } from 'react';

import { getApp, resolveScreen } from '../catalog/catalog';
import { BOARD_SIZES } from '../../sizes';
import { appSpecs } from '../catalog/spec-documents';
import { resolveCalloutTarget, resolveWalkTarget } from './callout-targets';
import { CapturePanel } from './capture-panel';
import { DocumentList } from './document-list';
import { FrameOnly } from './frame-only';
import { PanelsProvider } from './panels';
import { PhoneNavProvider } from './phone-nav';
import { findDocumentArea } from './document-areas';
import { applyCommand, readKeystroke } from './keyboard-navigation';
import { NotePage } from './note-page';
import { QuestionsPage } from './questions-page';
import { Rail } from './rail';
import { RecordPanel } from './record-panel';
import { SpecPage } from './spec-page';
import { SpecPanel } from './spec-panel';
import { Stage } from './stage';
import { Strip } from './strip';
import { ScreenControls, Toolbar } from './toolbar';
import { documentRoute } from './route';
import { useCanonicalHash, useBoardRoute } from './use-hash-route';

export function Viewer() {
  return (
    <PhoneNavProvider>
      <PanelsProvider>
        <ViewerBody />
      </PanelsProvider>
    </PhoneNavProvider>
  );
}

function ViewerBody() {
  const [route, navigate] = useBoardRoute();
  const app = getApp(route.app);
  const documentArea = findDocumentArea(app, route.area);

  // Every toolbar control has a key, and the arrows walk the rail and the
  // strip whichever kind of row is on show. Bound to the window rather than to
  // a control, so they work from the moment the page opens with nothing
  // focused. Declared before the branch below, because a hook cannot be.
  const specs = appSpecs(app);
  const { area, screen } = resolveScreen(app, route.area, route.screen);
  const screenSizes = screen.sizes?.length ? screen.sizes : app.sizes;
  const sizeId =
    route.size && screenSizes.includes(route.size)
      ? route.size
      : screenSizes[0];
  const theme =
    route.theme && app.themes.includes(route.theme)
      ? route.theme
      : app.defaultTheme;
  const state =
    route.state && screen.states.includes(route.state)
      ? route.state
      : 'default';
  const view = route.view ?? 'mock';

  const documentEntryKnown = Boolean(
    documentArea?.entries.some((entry) => entry.id === route.screen),
  );
  const documentEntryId = documentArea
    ? documentEntryKnown
      ? route.screen
      : documentArea.entries[0].id
    : undefined;
  // A citation names one line of one contract. When the address's document
  // is not one this app has, the first document opens — but the requirement
  // applies only when the address resolves to the named document.
  const req = documentEntryKnown ? route.req : undefined;
  const areaId = documentArea ? documentArea.id : area.id;
  const screenId = documentArea ? (documentEntryId as string) : screen.id;
  // A note is the one document with a theme: the frames it embeds follow the
  // toolbar, so the control and its key stay live while one is open.
  const note =
    documentArea?.id === 'scratchpad'
      ? app.notes?.find((candidate) => candidate.id === documentEntryId)
      : undefined;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const command = readKeystroke(event);
      if (!command) return;
      // A document has no size, no theme, no state and no capture, so those
      // keys are the browser's while one is open rather than silently doing
      // nothing to it.
      if (
        documentArea &&
        (command.kind === 'size' ||
          (command.kind === 'theme' && !note) ||
          command.kind === 'state' ||
          command.kind === 'view')
      ) {
        return;
      }
      const patch = applyCommand(command, {
        app,
        areaId,
        screenId,
        states: screen.states,
        sizes: screenSizes,
        sizeId,
        theme,
        state,
        view,
      });
      // Only once there is something to change: at the ends of a list, and for
      // a control with a single value, the keystroke stays the browser's — so a
      // long record panel still scrolls with the keyboard.
      if (!patch) return;
      event.preventDefault();
      navigate(patch);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    app,
    areaId,
    screenId,
    documentArea,
    note,
    screen.states,
    screenSizes,
    sizeId,
    theme,
    state,
    view,
    navigate,
  ]);

  const proposal = screen.proposals?.find(
    (candidate) => candidate.id === route.proposal,
  );
  const changes = Boolean(proposal && route.changes);

  // Opened with no hash, or one naming nothing, the address is corrected to
  // what actually resolved — otherwise Link copies a URL that does not open
  // what the copier is looking at. One call for both kinds of page, so the
  // hook order does not depend on which is showing.
  useCanonicalHash(
    documentArea
      ? documentRoute({
          app: app.id,
          area: documentArea.id,
          screen: screenId,
          req,
          isNote: Boolean(note),
          noteTheme: theme,
          arrivedTheme: route.theme,
          supportedThemes: app.themes,
        })
      : {
          app: app.id,
          area: area.id,
          screen: screen.id,
          size: sizeId,
          theme,
          state,
          view,
          // A frame keeps the proposal its address names, even one the screen
          // does not have, so the frame refuses it rather than the address
          // quietly turning into the baseline's.
          proposal: route.frame ? route.proposal : proposal?.id,
          changes,
          // The overlay, not a mode: `on` is the only value worth carrying,
          // and only where there are regions to number. A capture is a
          // photograph, so it carries none.
          callouts:
            view !== 'capture' &&
            (screen.callouts?.length ?? 0) > 0 &&
            route.callouts === 'on'
              ? 'on'
              : undefined,
          // A selection means something only while the regions are numbered.
          // With the overlay off there is nothing drawn for it to point at,
          // so the address drops it rather than keeping a hidden selection
          // that reappears the moment somebody turns the overlay on.
          callout:
            view !== 'capture' &&
            (screen.callouts?.length ?? 0) > 0 &&
            route.callouts === 'on' &&
            (screen.callouts ?? []).some(
              (callout) => callout.id === route.callout,
            )
              ? route.callout
              : undefined,
          frame: route.frame,
        },
    // A frame's address is the bench's own and is kept as asked, so a re-render,
    // a reload or a copied link refuses again rather than drawing the fallback
    // (REV-D B2).
    { keep: Boolean(route.frame) },
  );

  if (documentArea) {
    const spec =
      documentArea.id === 'specs'
        ? specs.find((candidate) => candidate.slug === documentEntryId)
        : undefined;
    const ReferenceBody =
      documentArea.id === 'references'
        ? app.references?.find((page) => page.id === documentEntryId)?.Page
        : undefined;

    return (
      <div className="flex h-full flex-col bg-sb-bg text-sb-ink">
        <Toolbar
          app={app}
          sizes={screenSizes}
          size={sizeId}
          theme={theme}
          onNavigate={navigate}
          crumbs={[documentArea.title, documentArea.entries.find((entry) => entry.id === documentEntryId)?.title ?? '']}
          // A document is prose at a reading measure: size and the screen's
          // own controls describe nothing here, so they hide rather than show
          // as dead controls (design/10 B8). A note keeps Theme.
          documentsOpen
          themeLive={Boolean(note)}
        />
        <div className="bd-row flex min-h-0 flex-1">
          <Rail
            app={app}
            activeArea={documentArea.id}
            onSelect={(nextArea) =>
              navigate({
                area: nextArea,
                screen: undefined,
                state: undefined,
                callout: undefined,
                proposal: undefined,
                changes: undefined,
                req: undefined,
              })
            }
          />
          {documentArea.entries.length > 1 ? (
            <DocumentList
              area={documentArea}
              activeEntry={documentEntryId as string}
              onSelect={(entryId) =>
                navigate({
                  area: documentArea.id,
                  screen: entryId,
                  req: undefined,
                })
              }
            />
          ) : null}
          <div className="bd-main flex min-w-0 flex-1 flex-col">
            {note ? (
              <NotePage key={note.id} app={app} note={note} theme={theme} />
            ) : spec ? (
              <SpecPage
                spec={spec}
                activeRequirement={req}
                onSelectRequirement={(requirementId) =>
                  navigate({ req: requirementId })
                }
                onNavigate={navigate}
              />
            ) : ReferenceBody ? (
              <ReferenceBody />
            ) : (
              <QuestionsPage
                app={app}
                onOpen={(question) =>
                  navigate({
                    area: 'specs',
                    screen: question.spec.slug,
                    req: question.requirement.id,
                  })
                }
              />
            )}
          </div>
          {spec ? (
            <SpecPanel
              app={app}
              spec={spec}
              requirementId={req}
              onNavigate={navigate}
            />
          ) : null}
        </div>
      </div>
    );
  }

  if (route.frame) {
    return (
      <FrameOnly
        app={app}
        area={area}
        screen={screen}
        proposalId={route.proposal}
        size={BOARD_SIZES[sizeId]}
        theme={theme}
        state={state}
        changes={changes}
        requested={{
          app: route.asked?.app,
          area: route.area,
          screen: route.screen,
          size: route.asked?.size,
          theme: route.asked?.theme,
        }}
      />
    );
  }

  const draw = proposal?.draw ?? screen.draw;
  const calloutList = screen.callouts ?? [];
  const calloutOrder = calloutList.map((callout) => callout.id);
  // A screen that names no regions has nothing to turn on, so the control and
  // the overlay stay off however the address arrived.
  const callouts =
    view !== 'capture' && calloutList.length > 0 && route.callouts === 'on'
      ? ('on' as const)
      : ('off' as const);
  // The frame behaves whatever the overlay is doing — walking is the default
  // and the only mode — except on a capture, which is a photograph.
  const walking = view !== 'capture';
  const activeCallout =
    callouts === 'on' && calloutOrder.includes(route.callout ?? '')
      ? route.callout
      : undefined;
  const calloutLabels = Object.fromEntries(
    calloutList.map((callout) => [callout.id, callout.title]),
  );

  // A region is a control only if it goes somewhere. The wheel, the readout
  // and the keys say what they are and cite their requirements; they are not
  // controls, and offering them as focusable buttons that do nothing is worse
  // than leaving them plain.
  // One destination, or none. A region naming two cannot answer a press —
  // pressing the summary row would open the details — so it is not a
  // control and the panel's Goes buttons offer both. A region that wants both
  // pressable declares a region per row instead, the way a button sits
  // inside a card.
  const walkable = (id: string) => {
    const targets = (
      calloutList.find((callout) => callout.id === id)?.goes ?? []
    ).filter((target) =>
      resolveWalkTarget(
        app,
        target,
        { area: area.id, screen: screen.id },
        state,
      ),
    );
    return targets.length === 1;
  };
  const interactive = walking ? calloutOrder.filter(walkable) : [];

  const onCallout = (id: string) => {
    // Following, not inspecting: the first place the region goes. Inspecting
    // is what the record panel's legend is for, which is why pressing a
    // region never selects it.
    const target = calloutList.find((callout) => callout.id === id)?.goes?.[0];
    const resolved = target
      ? resolveCalloutTarget(app, target, state)
      : undefined;
    if (resolved) navigate(resolved.patch);
  };

  // The shell's own navigation — tabs, back. A capture has no shell to walk.
  const onGo = walking
    ? (target: string) => {
        const resolved = resolveWalkTarget(
          app,
          target,
          { area: area.id, screen: screen.id },
          state,
        );
        if (resolved) navigate(resolved.patch);
      }
    : undefined;

  // The record's presentation describes the screen at every size.
  const label = {
    title: screen.title,
    size: size(sizeId),
    meta: `${theme} · ${screen.presentation.replace('-', ' ')} · ${state}${proposal ? ` · ${proposal.title}` : ''}`,
  };

  return (
    <div className="flex h-full flex-col bg-sb-bg text-sb-ink">
      <Toolbar
        app={app}
        sizes={screenSizes}
        size={sizeId}
        theme={theme}
        onNavigate={navigate}
        crumbs={[area.title, screen.title]}
      />
      <div className="bd-row flex min-h-0 flex-1">
        <Rail
          app={app}
          activeArea={area.id}
          onSelect={(nextArea) =>
            navigate({
              area: nextArea,
              screen: undefined,
              state: undefined,
              callout: undefined,
              proposal: undefined,
              changes: undefined,
              req: undefined,
            })
          }
        />
        <div className="bd-main flex min-w-0 flex-1 flex-col">
          <Strip
            app={app}
            area={area}
            activeScreen={screen.id}
            size={BOARD_SIZES[sizeId]}
            theme={theme}
            onSelect={(screenId) =>
              navigate({
                area: area.id,
                screen: screenId,
                state: undefined,
                proposal: undefined,
                changes: undefined,
                // Region ids are unique within a record, not across them:
                // the zoomed wheel names a `wheel` region too, so carrying a
                // selection to the next screen opens a different region's
                // legend without anybody having chosen it.
                callout: undefined,
              })
            }
          />
          {/* The canvas, with the screen's own controls floating on it. */}
          <div className="bd-canvas relative flex min-h-0 flex-1 flex-col">
          {view === 'capture' ? (
            <CapturePanel
              app={app}
              area={area}
              screen={screen}
              size={BOARD_SIZES[sizeId]}
              theme={theme}
              state={state}
            />
          ) : (
            <Stage
              app={app}
              size={BOARD_SIZES[sizeId]}
              theme={theme}
              state={state}
              changes={changes}
              draw={draw}
              drawingKey={`${app.id}:${area.id}:${screen.id}:${proposal?.id ?? 'baseline'}:${state}`}
              label={label}
              callouts={callouts}
              calloutOrder={calloutOrder}
              calloutLabels={calloutLabels}
              calloutInteractive={interactive}
              activeCallout={activeCallout}
              onCallout={onCallout}
              onGo={onGo}
            />
          )}
          <ScreenControls
            screen={screen}
            state={state}
            view={view}
            changes={changes}
            hasProposal={Boolean(proposal)}
            callouts={callouts}
            capturesOpen={view === 'capture'}
            onNavigate={navigate}
          />
          </div>
        </div>
        <RecordPanel
          app={app}
          area={area}
          screen={screen}
          size={sizeId}
          theme={theme}
          state={state}
          route={route}
          activeCallout={activeCallout}
          onNavigate={navigate}
        />
      </div>
    </div>
  );
}

function size(sizeId: keyof typeof BOARD_SIZES): string {
  const value = BOARD_SIZES[sizeId];
  return `${value.width} × ${value.height}`;
}
