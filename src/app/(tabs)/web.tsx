import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { memo, type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type GestureResponderEvent, PanResponder, View } from 'react-native';
import Svg, { Circle, G, Line, Rect as SvgRect, Text as SvgText, type TextProps } from 'react-native-svg';

import { getGraph, type GraphData } from '@/db/relationships';
import { homeCircles, pickerCircles } from '@/lib/circles';
import { displayTitle, initials } from '@/lib/display';
import {
  connectedTo,
  fitView,
  gestureTransform,
  groupBoxes,
  layoutGraph,
  needsRedraw,
  pickSubgraph,
  type Point,
  type Rect,
  touchesRect,
  type View2D,
  visibleRect,
} from '@/lib/graphLayout';
import { CircleSearch } from '@/ui/CircleSearch';
import { Button, Card, Chip, ChipRow, Empty, T } from '@/ui/components';
import { colorFor, type Theme, useTheme } from '@/ui/theme';
import { useData } from '@/ui/useData';

const ME = 'me';
const R = 22;
const SPACING = 110;
const MIN_SCALE = 0.15;
const MAX_SCALE = 4;
const TAP_SLOP = 8;
// Below this zoom, lines are too short for their labels to stay readable.
const LABEL_MIN_SCALE = 0.8;
// Extra drawing past each screen edge, as a share of the screen, so a pan doesn't uncover blank space.
const OVERDRAW = 0.35;

type Node = { id: string; title: string; short: string; role: string | null; photo: string | null; point: Point };
type Edge = { id: string; a: string; b: string; aLabel: string; bLabel: string };
/** People with no path to you, drawn together under a circle they share. */
type Group = { id: string; name: string; rect: Rect };

function buildGraph(data: GraphData, showAll: boolean, circleId: string | null) {
  const all: Edge[] = data.relationships.map((r) => ({
    id: r.id,
    a: r.a_id ?? ME,
    b: r.b_id,
    aLabel: data.labels.get(r.a_label_id) ?? '',
    bLabel: data.labels.get(r.b_label_id) ?? '',
  }));
  const circle = data.circles.find((c) => c.id === circleId);
  const members = circle?.members;
  const { ids, edges } = pickSubgraph(
    ME,
    data.people.map((p) => p.id),
    all,
    { showAll, members },
  );
  const shown = new Set(ids);
  const people = data.people.filter((p) => shown.has(p.id));
  // Anyone not tied to you, even through others, is grouped by circle. Inside one circle there's nothing to split.
  const tied = connectedTo(ME, edges);
  const groupOf = new Map(circle ? [] : [...homeCircles(data.circles)].filter(([id]) => shown.has(id) && !tied.has(id)));
  const points = layoutGraph(
    ids,
    edges.map((e) => [e.a, e.b]),
    { center: shown.has(ME) ? ME : undefined, spacing: SPACING, iterations: ids.length > 150 ? 150 : 300, groupOf },
  );
  const nodes: Node[] = [
    ...(shown.has(ME) ? [{ id: ME, title: 'Me', short: 'Me', role: null, photo: null, point: points.get(ME)! }] : []),
    ...people.map((p) => {
      const title = displayTitle(p).title;
      return {
        id: p.id,
        title,
        short: title.length > 16 ? `${title.slice(0, 15)}…` : title,
        role: circle?.roles.get(p.id) ?? null,
        photo: p.photo_path,
        point: points.get(p.id)!,
      };
    }),
  ];
  const names = new Map(data.circles.map((x) => [x.id, x.name]));
  const groups: Group[] = [...groupBoxes(points, groupOf, SPACING)].map(([id, rect]) => ({
    id,
    name: names.get(id) ?? '',
    rect,
  }));
  return { nodes, edges, groups };
}

/** Text with an outline in the background color, so it stays readable over lines. */
function HaloText({ halo, haloWidth, children, ...props }: TextProps & { halo: string; haloWidth: number; children: ReactNode }) {
  return (
    <>
      <SvgText {...props} stroke={halo} strokeWidth={haloWidth} strokeLinejoin="round">
        {children}
      </SvgText>
      <SvgText {...props}>{children}</SvgText>
    </>
  );
}

type Graph = ReturnType<typeof buildGraph>;

/** Points a view has to include to show the whole graph. */
const extent = (graph: Graph): Point[] => [
  ...graph.nodes.map((n) => n.point),
  ...graph.groups.flatMap(({ rect }) => [
    { x: rect.minX, y: rect.minY },
    { x: rect.maxX, y: rect.maxY },
  ]),
];

/**
 * Draws the graph at `view`, plus `margin` past each edge. Photos are images over the drawing, not
 * part of it: the drawing is one bitmap, and photos inside it are decoded at full size.
 */
const GraphCanvas = memo(function GraphCanvas({
  graph,
  byId,
  view,
  width,
  height,
  margin,
  selected,
  neighbors,
  c,
}: {
  graph: Graph;
  byId: Map<string, Node>;
  view: View2D;
  width: number;
  height: number;
  margin: Point;
  selected: string | null;
  neighbors: Set<string>;
  c: Theme;
}) {
  const fontScale = 1 / Math.max(view.scale, 0.6);
  const showLabels = view.scale >= LABEL_MIN_SCALE;
  const dim = (id: string) => selected !== null && id !== selected && !neighbors.has(id);
  const rect = visibleRect(view, width, height, margin);
  const nodes = graph.nodes.filter((n) => touchesRect(rect, n.point, n.point, R + 40 * fontScale));
  const edges = graph.edges.filter((e) => {
    const a = byId.get(e.a);
    const b = byId.get(e.b);
    return !!a && !!b && touchesRect(rect, a.point, b.point);
  });
  const groups = graph.groups.filter(({ rect: b }) =>
    touchesRect(rect, { x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }),
  );
  const photoSize = R * 2 * view.scale;

  return (
    <>
      <Svg width={width + margin.x * 2} height={height + margin.y * 2}>
        <G transform={`translate(${view.x + margin.x} ${view.y + margin.y}) scale(${view.scale})`}>
          {groups.map(({ id, name, rect: box }) => {
            const maxChars = Math.floor((box.maxX - box.minX) / (9 * fontScale));
            return (
              <G key={id}>
                <SvgRect
                  x={box.minX}
                  y={box.minY}
                  width={box.maxX - box.minX}
                  height={box.maxY - box.minY}
                  rx={18}
                  fill={c.chip}
                  fillOpacity={0.5}
                />
                <SvgText
                  x={(box.minX + box.maxX) / 2}
                  y={box.minY + 6 + 14 * fontScale}
                  fill={c.muted}
                  fontSize={14 * fontScale}
                  fontWeight="700"
                  textAnchor="middle"
                >
                  {name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name}
                </SvgText>
              </G>
            );
          })}
          {edges.map((e) => {
            const a = byId.get(e.a)!;
            const b = byId.get(e.b)!;
            const lit = selected !== null && (e.a === selected || e.b === selected);
            return (
              <Line
                key={e.id}
                x1={a.point.x}
                y1={a.point.y}
                x2={b.point.x}
                y2={b.point.y}
                stroke={lit ? c.primary : c.muted}
                strokeOpacity={lit ? 0.9 : selected !== null ? 0.15 : 0.45}
                strokeWidth={(lit ? 2.5 : 1.5) * fontScale}
              />
            );
          })}
          {nodes.map((n) => {
            const faded = dim(n.id);
            const label = initials(n.id === ME ? 'Me' : n.title) ?? '?';
            return (
              <G key={n.id}>
                {/* Opaque backing so lines don't show through faded nodes. */}
                <Circle cx={n.point.x} cy={n.point.y} r={R} fill={c.bg} />
                <G opacity={faded ? 0.25 : 1}>
                  {n.id === selected ? (
                    <Circle cx={n.point.x} cy={n.point.y} r={R + 4} fill="none" stroke={c.primary} strokeWidth={3} />
                  ) : null}
                  <Circle cx={n.point.x} cy={n.point.y} r={R} fill={n.id === ME ? c.primary : colorFor(n.id)} />
                  {n.photo ? null : (
                    <SvgText
                      x={n.point.x}
                      y={n.point.y + 5}
                      fill={n.id === ME ? c.primaryText : '#fff'}
                      fontSize={15}
                      fontWeight="700"
                      textAnchor="middle"
                    >
                      {label}
                    </SvgText>
                  )}
                  <HaloText
                    x={n.point.x}
                    y={n.point.y + R + 4 + 12 * fontScale}
                    fill={c.text}
                    halo={c.bg}
                    haloWidth={3 * fontScale}
                    fontSize={12 * fontScale}
                    textAnchor="middle"
                  >
                    {n.short}
                  </HaloText>
                  {n.role ? (
                    <HaloText
                      x={n.point.x}
                      y={n.point.y + R + 4 + 27 * fontScale}
                      fill={c.muted}
                      halo={c.bg}
                      haloWidth={3 * fontScale}
                      fontSize={11 * fontScale}
                      fontStyle="italic"
                      textAnchor="middle"
                    >
                      {n.role.length > 18 ? `${n.role.slice(0, 17)}…` : n.role}
                    </HaloText>
                  ) : null}
                </G>
              </G>
            );
          })}
          {edges.map((e) => {
            if (!showLabels || selected === null || (e.a !== selected && e.b !== selected)) return null;
            const a = byId.get(e.a)!;
            const b = byId.get(e.b)!;
            // What the other person is to the selected one, placed nearer the other person.
            const [from, to, text] = e.a === selected ? [a, b, e.bLabel] : [b, a, e.aLabel];
            const x = from.point.x + (to.point.x - from.point.x) * 0.6;
            const y = from.point.y + (to.point.y - from.point.y) * 0.6;
            return (
              <HaloText
                key={`l${e.id}`}
                x={x}
                y={y + 4 * fontScale}
                fill={c.primary}
                halo={c.bg}
                haloWidth={4 * fontScale}
                fontSize={12 * fontScale}
                fontWeight="600"
                textAnchor="middle"
              >
                {text}
              </HaloText>
            );
          })}
        </G>
      </Svg>
      {nodes.map((n) => {
        if (!n.photo) return null;
        const x = view.x + margin.x + n.point.x * view.scale;
        const y = view.y + margin.y + n.point.y * view.scale;
        return (
          <Image
            key={n.id}
            source={{ uri: n.photo }}
            recyclingKey={n.id}
            contentFit="cover"
            style={{
              position: 'absolute',
              left: x - photoSize / 2,
              top: y - photoSize / 2,
              width: photoSize,
              height: photoSize,
              borderRadius: photoSize / 2,
              opacity: dim(n.id) ? 0.25 : 1,
            }}
          />
        );
      })}
    </>
  );
});

const touchPoints = (e: GestureResponderEvent) =>
  e.nativeEvent.touches.map((t) => ({ x: t.locationX, y: t.locationY }));

export default function WebScreen() {
  const { focus, circle: circleParam } = useLocalSearchParams<{ focus?: string; circle?: string }>();
  const c = useTheme();
  const { data } = useData(getGraph, []);
  const [showAll, setShowAll] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  // A circle passed in the route wins until a chip is tapped; the tab keeps its last params.
  const [circlePick, setCirclePick] = useState<{ param?: string; id: string | null } | null>(null);
  const circleId =
    circlePick && circlePick.param === circleParam ? circlePick.id : (circleParam ?? null);
  const circle = data?.circles.find((x) => x.id === circleId) ?? null;

  const graph = useMemo(
    () => (data ? buildGraph(data, showAll, circle?.id ?? null) : null),
    [data, showAll, circle],
  );
  const circlePicker = pickerCircles(data?.circles ?? [], circleId ? [circleId] : []);
  const byId = useMemo(() => new Map(graph?.nodes.map((n) => [n.id, n]) ?? []), [graph]);
  const focusId = focus && byId.has(focus) ? focus : byId.has(ME) ? ME : null;

  // Pan/zoom and selection reset whenever the graph, focus or screen size changes.
  const resetKey = `${graph?.nodes.length}:${graph?.edges.length}:${focusId}:${showAll}:${circle?.id}:${graph?.groups.map((g) => g.id).join()}:${size.w}x${size.h}`;
  const base = useMemo<View2D>(() => {
    if (!graph) return { scale: 1, x: 0, y: 0 };
    if (focusId && focusId !== ME) {
      const p = byId.get(focusId)!.point;
      return { scale: 1.2, x: size.w / 2 - p.x * 1.2, y: size.h / 2 - p.y * 1.2 };
    }
    return fitView(extent(graph), size.w, size.h, R + 24);
  }, [graph, byId, focusId, size]);
  const [moved, setMoved] = useState<View2D & { key: string }>({ key: '', ...base });
  const view = moved.key === resetKey ? moved : base;
  // Where a pan or pinch has moved the view to; drawn by moving the finished drawing until release.
  const [live, setLive] = useState<(View2D & { key: string }) | null>(null);
  const shown = live?.key === resetKey ? live : view;
  // The view the graph was last drawn at; after a short pan the drawing is just moved, not redrawn.
  const [drawnAt, setDrawnAt] = useState<View2D & { key: string }>({ key: '', ...base });
  const drawn = drawnAt.key === resetKey ? drawnAt : view;
  const margin = useMemo(() => ({ x: size.w * OVERDRAW, y: size.h * OVERDRAW }), [size]);
  const [picked, setPicked] = useState<{ key: string; id: string | null }>({ key: '', id: null });
  const selected = picked.key === resetKey ? picked.id : focusId;

  const neighbors = useMemo(() => {
    const set = new Set<string>();
    for (const e of graph?.edges ?? []) {
      if (e.a === selected) set.add(e.b);
      if (e.b === selected) set.add(e.a);
    }
    return set;
  }, [graph, selected]);

  // Everything drawn: groups, and each node's circle with the name and role under it.
  const bounds = useMemo(() => {
    const pts = graph ? extent(graph) : [];
    return {
      minX: Math.min(...pts.map((p) => p.x)) - R * 4,
      maxX: Math.max(...pts.map((p) => p.x)) + R * 4,
      minY: Math.min(...pts.map((p) => p.y)) - R * 2,
      maxY: Math.max(...pts.map((p) => p.y)) + R * 4,
    };
  }, [graph]);

  const latest = useRef({ view, drawn, margin, bounds, size, selected, nodes: graph?.nodes ?? [], resetKey });
  useLayoutEffect(() => {
    latest.current = { view, drawn, margin, bounds, size, selected, nodes: graph?.nodes ?? [], resetKey };
  });

  // The handlers only read `latest` while a gesture runs, never during render.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() => {
    let start: View2D = { scale: 1, x: 0, y: 0 };
    let startTouches: { x: number; y: number }[] = [];
    let travel = 0;
    let multi = false;
    let current: (View2D & { key: string }) | null = null;

    const rebase = (e: GestureResponderEvent) => {
      start = current ?? latest.current.view;
      startTouches = touchPoints(e);
    };

    const move = (next: View2D & { key: string }) => {
      current = next;
      setLive(next);
    };

    const commit = () => {
      if (current) {
        const { drawn: was, margin: m, bounds: b, size: sz } = latest.current;
        setMoved(current);
        setDrawnAt(needsRedraw(was, current, sz.w, sz.h, m, b) ? current : { key: current.key, ...was });
      }
      setLive(null);
    };

    const tap = (x: number, y: number) => {
      const { selected: sel, nodes, resetKey: key } = latest.current;
      const v = current ?? latest.current.view;
      const wx = (x - v.x) / v.scale;
      const wy = (y - v.y) / v.scale;
      const hit = nodes.find((n) => Math.hypot(n.point.x - wx, n.point.y - wy) <= R * 1.4);
      if (hit && hit.id === sel && hit.id !== ME) router.push(`/person/${hit.id}`);
      else setPicked({ key, id: hit?.id ?? null });
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        travel = 0;
        multi = false;
        current = null;
        rebase(e);
      },
      onPanResponderMove: (e) => {
        const now = touchPoints(e);
        if (now.length !== startTouches.length) {
          rebase(e);
          return;
        }
        const key = latest.current.resetKey;
        if (now.length >= 2) {
          multi = true;
          const [a0, b0] = startTouches;
          const [a1, b1] = now;
          const d0 = Math.hypot(a0.x - b0.x, a0.y - b0.y) || 1;
          const d1 = Math.hypot(a1.x - b1.x, a1.y - b1.y);
          const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, start.scale * (d1 / d0)));
          const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
          const m1 = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 };
          const wx = (m0.x - start.x) / start.scale;
          const wy = (m0.y - start.y) / start.scale;
          move({ key, scale, x: m1.x - wx * scale, y: m1.y - wy * scale });
        } else if (now.length === 1) {
          const dx = now[0].x - startTouches[0].x;
          const dy = now[0].y - startTouches[0].y;
          travel = Math.max(travel, Math.hypot(dx, dy));
          move({ key, scale: start.scale, x: start.x + dx, y: start.y + dy });
        }
      },
      onPanResponderRelease: (e) => {
        if (!multi && travel < TAP_SLOP) tap(e.nativeEvent.locationX, e.nativeEvent.locationY);
        commit();
      },
      onPanResponderTerminate: commit,
    });
  });

  if (!graph) return null;

  if (graph.edges.length === 0 && !showAll && !data?.circles.length) {
    return (
      <Empty
        title="No relationships yet"
        body="Add them from a person’s page under Relationships: who’s whose brother, friend, partner, and how they know you."
      />
    );
  }

  const sel = selected ? byId.get(selected) : null;
  const showLabels = view.scale >= LABEL_MIN_SCALE;
  const t = gestureTransform(drawn, shown, margin);

  return (
    <View style={{ flex: 1 }}>
      <View
        style={{ flex: 1, overflow: 'hidden' }}
        onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
        {...responder.panHandlers}
      >
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: -margin.x,
            top: -margin.y,
            width: size.w + margin.x * 2,
            height: size.h + margin.y * 2,
            transformOrigin: [0, 0, 0],
            transform: [{ translateX: t.translateX }, { translateY: t.translateY }, { scale: t.scale }],
          }}
        >
          <GraphCanvas
            graph={graph}
            byId={byId}
            view={drawn}
            width={size.w}
            height={size.h}
            margin={margin}
            selected={selected}
            neighbors={neighbors}
            c={c}
          />
        </View>
      </View>

      <View style={{ position: 'absolute', top: 10, left: 0, right: 0, gap: 8 }}>
        {data?.circles.length ? (
          <ChipRow scroll>
            <Chip label="All" active={!circle} onPress={() => setCirclePick({ param: circleParam, id: null })} />
            {circlePicker.shown.map((x) => (
              <Chip
                key={x.id}
                label={x.name}
                active={circle?.id === x.id}
                onPress={() => setCirclePick({ param: circleParam, id: circle?.id === x.id ? null : x.id })}
              />
            ))}
            <CircleSearch
              circles={data.circles.map((x) => ({ ...x, count: x.members.size }))}
              selected={circle ? [circle.id] : []}
              hidden={circlePicker.hidden}
              onPick={(id) => setCirclePick({ param: circleParam, id: circle?.id === id ? null : id })}
            />
          </ChipRow>
        ) : null}
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, paddingHorizontal: 12 }}>
          {circle ? null : <Chip label="Everyone" active={showAll} onPress={() => setShowAll((s) => !s)} />}
          <Chip
            label="Fit"
            onPress={() => {
              const fit = { key: resetKey, ...fitView(extent(graph), size.w, size.h, R + 24) };
              setMoved(fit);
              setDrawnAt(fit);
            }}
          />
        </View>
      </View>

      {!sel && circle ? (
        <Card style={{ position: 'absolute', left: 12, right: 12, bottom: 12 }}>
          <T variant="label">{circle.name}</T>
          <T variant="small">
            {circle.members.size} {circle.members.size === 1 ? 'person' : 'people'} · {graph.edges.length}{' '}
            {graph.edges.length === 1 ? 'connection' : 'connections'}. Tap someone to see how they know the others.
          </T>
        </Card>
      ) : null}
      {sel ? (
        <Card style={{ position: 'absolute', left: 12, right: 12, bottom: 12, flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <T variant="label" numberOfLines={1}>
              {sel.title}
            </T>
            <T variant="small">
              {sel.role ? `${sel.role} · ` : ''}
              {neighbors.size} {neighbors.size === 1 ? 'connection' : 'connections'}
              {!showLabels && neighbors.size ? ' · zoom in to see how' : ''}
            </T>
          </View>
          {sel.id !== ME ? <Button title="Open" small onPress={() => router.push(`/person/${sel.id}`)} /> : null}
        </Card>
      ) : null}
    </View>
  );
}
