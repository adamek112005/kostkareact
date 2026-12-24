import HomeIcon from './HomeIcon.jsx';
import { setPosition } from '../domain/homePosition.js';
import { recentSettings } from '../domain/recentColumns.js';
import RecentColumns from './RecentColumns.jsx';
import { useLayoutEffect, useRef, useState } from 'react';
import { editAllTileStyles, FONTS, resetHomeLayout, canHide, setVisibility, recentPart, HOME_ELEMENTS, HOME_LABELS, TILE_SHAPES, BUBBLES, ICONS, METRICS, TILE_IDS, changeTile, nextTileId, metricFor, tileLabel, tileKey, TIMER_ROWS } from '../domain/homeLayout.js';
import { CUBE_TEXTURES, DEFAULT_PROFILE } from '../domain/personalization.js';
import { THEMES, themeDesign } from '../domain/themes.js';

const fonts = { system: 'System', sans: 'Arial', mono: 'Monospace', serif: 'Georgia', verdana: 'Verdana', trebuchet: 'Trebuchet MS' };
const iconSamples = {
  Battery: 'M2 6h17v12H2zM22 10v4M5 9h9v6H5z',
  Sliders: 'M3 6h5m4 0h9M3 12h10m4 0h4M3 18h4m4 0h10M8 4h4v4H8zM13 10h4v4h-4zM7 16h4v4H7z',
  Vial: 'M6 3h12M8 3v14a4 4 0 0 0 8 0V3M8 12h8',
  Drop: 'M12 2C10 6 5 10 5 15a7 7 0 0 0 14 0c0-5-5-9-7-13Z',
};
function IconSample({ name, reverse }) {
  if (!iconSamples[name]) return <HomeIcon name={name} reverse={reverse} value={75}>Aa</HomeIcon>;
  return <svg className="home-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d={iconSamples[name]} /></svg>;
}

function Choice({ label, value, options, onChange, reverse }) {
  const panel = useRef(null);
  const values = Array.isArray(options) ? options.map(key => [key, key]) : Object.entries(options);
  if (label !== 'Edit home') {
    const font = options === fonts || label === 'Font';
    const weight = label === 'Weight';
    const icon = label === 'Icon';
    const current = values.find(([key]) => key === String(value))?.[1] ?? 'Default';
    const preview = key => ({ fontFamily: font ? FONTS[key] : undefined, fontWeight: weight && key ? Number(key) : undefined });
    return <details className="home-picker" ref={panel}>
      <summary><span>{label}</span><b style={preview(value)}>{icon && <IconSample name={value} reverse={reverse} />}{current}</b><HomeIcon name="Chevron" /></summary>
      <div role="group" aria-label={label} className={icon ? 'icon-choices' : undefined}>
        {values.map(([key,title]) => <button key={key} type="button" aria-pressed={key === String(value)} onClick={() => {
          panel.current.open = false;
          panel.current.querySelector('summary').focus({ preventScroll:true });
          onChange(key);
        }}>
          {icon && <IconSample name={key} reverse={reverse} />}
          {font && <span aria-hidden="true" style={preview(key)}>Aa 12</span>}
          <span style={weight ? preview(key) : undefined}>{title}</span>
        </button>)}
      </div>
    </details>;
  }
  return <label>{label}<select value={value} onChange={event => onChange(event.target.value)}>
    {values.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
  </select></label>;
}
function Slider({ label, value, divisor = 1, min, max, unit = '%', onChange }) {
  return <label className="home-slider"><span>{label} <output>{value / divisor}{unit}</output></span>
    <input type="range" style={{ '--progress': `${100 * (value - min) / (max - min)}%` }} aria-label={label} aria-valuetext={`${value / divisor}${unit}`} min={min} max={max} value={value} onChange={event => onChange(Number(event.target.value))} /></label>;
}
function Swatch({ label, value, fallback, onChange }) {
  return <label className="home-swatch">{label}<input type="color" value={value || fallback} onChange={event => onChange(event.target.value)} /></label>;
}
function Toggle({ label, checked, onChange }) {
  return <label className="home-check"><input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} />{label}</label>;
}
function MoveButtons({ index, total, move }) {
  return <div className="home-inline">
    <button disabled={index <= 0} onClick={() => move(-1)}><HomeIcon name="Up" />Earlier</button>
    <button disabled={index >= total - 1} onClick={() => move(1)}><HomeIcon name="Up" reverse />Later</button>
  </div>;
}

function Options({ editor, profile: p, tab, cubeView, allTiles }) {
  const { selected: id, change, select } = editor;
  const { items, rows } = p.home;
  const item = items[id] || {};
  const tile = id.startsWith('tile-') && id.slice(5);
  const extra = tile && !TILE_IDS.includes(tile);
  const row = ['previous','reset','next'].includes(id) ? 'controls' :
    ['tps','fluency','moves'].includes(id) ? 'timer' : id;
  const rowIndex = rows.indexOf(row);
  const set = (key, value, gesture) => change(allTiles ? editAllTileStyles(p,key,value) : { ...p, home: { ...p.home, items: { ...items, [id]: { ...item, [key]: value } } } }, gesture);
  const tileFill = value => change(allTiles ? editAllTileStyles(p, 'fillColor', value) :
    { ...p, tiles:{ ...p.tiles, colors:{ ...p.tiles.colors, [tile]:value } } }, 'fill');
  const field = (section, key, value, gesture) => change({ ...p, [section]: { ...p[section], [key]: value } }, gesture);
  const slider = (key, label, min, max, initial, unit = 'px') => <Slider {...{ label, min, max, unit }} value={item[key] ?? initial} onChange={value => set(key, value, key)} />;
  const modify = (action, value) => {
    change(changeTile(p, action, tile, value));
    if (action === 'duplicate') select(tileKey(nextTileId(p.tiles)));
    if (action === 'remove') select('');
  };
  const placed = p.home.positions[id];
  const customText = (tile || HOME_LABELS[id]) && <label className="custom-label">
    {tile && metricFor(p.tiles,tile) !== 'Text' ? 'Label' : 'Text'}
    <input type="text" maxLength={100} placeholder={id === 'connect' ? 'No label' : tile ? metricFor(p.tiles,tile) : HOME_LABELS[id]}
      value={item.text ?? (id === 'connect' ? HOME_LABELS.connect : '')} onChange={event => set('text', event.target.value, 'text')} />
    {id === 'connect' && <small>Leave blank to hide the connection label.</small>}
  </label>;
  if (tab === 'Position' && recentPart(id)) return <>
    <small>Recent solves moves as a single section.</small>
    <button onClick={() => select('recentGroup')}>Edit Recent solves</button>
    <button onClick={() => editor.setMoving(true)}>Move section</button>
  </>;
  if (tab === 'Position') return <>
    <button onClick={() => editor.setMoving(true)}>Move freely</button>
    {placed && <button onClick={() => change(setPosition(p,id,null))}>Return to automatic layout</button>}
    {!placed && <>
    {id === 'chart' && <Choice label="Chart position" value={item.placement || 'center'}
      options={{ center: 'Center', left: 'Left', right: 'Right', above: 'Above tiles', below: 'Below tiles' }}
      onChange={v => set('placement',v)} />}
    {tile && <MoveButtons index={p.tiles.order.indexOf(tile)} total={p.tiles.order.length} move={delta => modify('move', delta)} />}
    {rowIndex >= 0 && <>
      <small>Move {row === 'controls' ? 'scramble controls' : row} row</small>
      <MoveButtons index={rowIndex} total={rows.length} move={delta => {
        const order = [...rows];
        order.splice(rowIndex, 1);
        order.splice(rowIndex + delta, 0, row);
        change({ ...p, home: { ...p.home, rows: order } });
      }} />
    </>}
    {slider('x', 'Horizontal', -14, 14, 0)}
    {slider('y', 'Vertical', -12, 24, 0)}
    </>}
  </>;
  if (tab === 'Text') return <>
    {!allTiles && customText}
    {id === 'chart' ? <>
      <Toggle label="Show times" checked={p.chart.showLabels} onChange={v => field('chart','showLabels',v)} />
      <Choice label="Label font" options={fonts} value={item.font || p.chart.labelFont}
        onChange={labelFont => change({ ...p, chart: { ...p.chart, labelFont },
          home: { ...p.home, items: { ...items, chart: { ...item, font: undefined } } } })} />
      <Slider label="Outline width" value={p.chart.outlineWidth} min={0} max={30} unit="px" divisor={10} onChange={v => field('chart','outlineWidth',v,'outline')} />
      <Toggle label="Percentages" checked={p.chart.showPercent && p.chart.showLabels} onChange={v => change({ ...p, chart: { ...p.chart, showPercent:v, showLabels:v || p.chart.showLabels } })} />
      <Slider label="Label size" value={p.chart.labelSize} min={70} max={130} onChange={v => field('chart','labelSize',v,'labelSize')} />
      <Swatch label="Labels" value={p.chart.labelColor} onChange={v => field('chart','labelColor',v,'labelColor')} />
      <Swatch label="Outline" value={p.chart.outlineColor} onChange={v => field('chart','outlineColor',v,'outlineColor')} />
    </> : <>
      {id === 'timer' ? <Slider label="Digits" min={70} max={130} value={p.timer.size} onChange={v => field('timer','size',v,'timerSize')} /> : slider('textSize','Text size',75,135,100,'%')}
      {id === 'timer' && p.timer.color && <button onClick={() => field('timer','color',null)}>Use default timer color</button>}
      <Swatch label="Text" value={id === 'timer' ? p.timer.color : item.color} fallback={p.textColor || (p.darkMode ? '#ffffff' : '#111827')} onChange={v => id === 'timer' ? field('timer','color',v,'timerColor') : set('color',v,'color')} />
    </>}
    {id !== 'chart' && <Choice label="Font" value={id === 'timer' ? p.timer.font : item.font || ''} options={id === 'timer' ? fonts : { '': 'Default', ...fonts }} onChange={v => id === 'timer' ? field('timer','font',v) : set('font',v)} />}
    <Choice label="Weight" value={item.weight || ''} options={{ '': 'Default', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 900: 'Black' }} onChange={v => set('weight',v ? Number(v) : undefined)} />
    <Toggle label="Italic" checked={!!item.italic} onChange={v => set('italic', v)} />
    {slider('spacing','Letter spacing',-1,4,0)}
    {['timer','scramble','hint','moves','recent','result','statistics'].includes(id) &&
      <Choice label="Alignment" value={item.align || ''} options={{ '': 'Default', start: 'Left', center: 'Center', end: 'Right' }} onChange={v => set('align',v)} />}
  </>;
  if (tab === 'Data') return tile ? <>
    <Choice label="Statistic" value={metricFor(p.tiles,tile)} options={METRICS} onChange={v => modify('metric',v)} />
    {!allTiles && customText}
    {metricFor(p.tiles,tile) !== 'Text' && <Choice label="Show" options={{ '': 'Global setting', both: 'Name and value', value: 'Value only', name: 'Name only' }}
      value={item.content || ''} onChange={v => set('content',v)} />}
    <Toggle label="Visible" checked={p.tiles.visible.includes(tile)} onChange={v => modify(v ? 'show' : 'hide')} />
    <div className="home-inline">
      <button disabled={!nextTileId(p.tiles)} onClick={() => modify('duplicate')}>Duplicate</button>
      {extra && <button className="home-delete" onClick={() => modify('remove')}>Remove</button>}
    </div>
    <small>Moves, TPS and Fluency use the latest recorded solve.</small>
  </> : <>
    <RecentColumns tiles={p.tiles} update={(key,value) => field('tiles',key,value)} />
  </>;
  return <>
    {id === 'cube' && <>
      <Choice label="3D texture" options={CUBE_TEXTURES} value={p.cubeTexture} onChange={cubeTexture => change({ ...p, cubeTexture })} />
      {cubeView !== '3D' && <small>3D preview only. Simulation stays set to {cubeView === 'Off' ? 'Target' : cubeView}.</small>}
    </>}
    {(tile || id === 'result') && <div role="group" aria-label="Shape" className="shape-buttons">
      {Object.entries(TILE_SHAPES).map(([key,title]) => <button key={key} type="button"
        aria-pressed={(item.tileShape || 'auto') === key} onClick={() => set('tileShape',key)}>
        <span aria-hidden="true" className={'shape-sample sample-' + key} />{title}
      </button>)}
    </div>}
    <div className="home-inline">
      <Toggle label="Frame" checked={item.frame !== false} onChange={v => set('frame',v)} />
      <Toggle label="Background" checked={item.fill !== false} onChange={v => set('fill',v)} />
    </div>
    {id === 'connect' && <Toggle label="Icon only" checked={!!item.iconOnly} onChange={v=>set('iconOnly',v)} />}
    {id === 'session' && <div className="home-inline">
      {['iconOnly','hideName'].map(mode => <Toggle key={mode} label={mode === 'iconOnly' ? 'Icon only' : 'Hide name'}
        checked={!!item[mode]} onChange={enabled => change({ ...p, home:{ ...p.home, items:{ ...items,
          session:{ ...item, iconOnly:false, hideName:false, [mode]:enabled }
        } } })} />)}
    </div>}
    {id === 'connect' ? <>
      <Toggle label="Connection icon" checked={item.showConnectionIcon !== false} onChange={v=>set('showConnectionIcon',v)} />
      {item.showConnectionIcon !== false && <Choice label="Icon" options={ICONS.connect} value={item.icon || 'Bluetooth'} onChange={v=>set('icon',v)} />}
      <Toggle label="Battery icon" checked={item.showBatteryIcon !== false} onChange={v=>set('showBatteryIcon',v)} />
      {!item.iconOnly && <Toggle label="Battery percentage" checked={item.showBatteryPercent !== false} onChange={v=>set('showBatteryPercent',v)} />}
      {items.battery?.hidden && <button type="button" onClick={()=>change(setVisibility(p,'battery',true))}>Show hidden battery</button>}
    </> : ICONS[id] && <Choice label="Icon" reverse={id === 'next'} options={ICONS[id]} value={item.icon || ICONS[id][0]} onChange={v => set('icon',v)} />}
    {id === 'scramble' && <>
      <Choice label="Bubble" value={item.shape || 'auto'} options={BUBBLES} onChange={v => set('shape',v)} />
      {item.shape !== 'card' && item.shape !== 'plain' && slider('tail','Tail position',10,90,50,'%')}
    </>}
    {id === 'chart' ? <>
      <Slider label="Chart size" value={p.chart.size} min={70} max={140} onChange={v => field('chart','size',v,'size')} />
      <div className="home-swatches">{Object.entries(p.chart.colors).map(([stage, value]) => <Swatch key={stage} label={stage === 'cross' ? 'Cross' : stage.toUpperCase()} value={value}
        onChange={v => field('chart','colors',{ ...p.chart.colors, [stage]: v }, stage)} />)}</div>
    </> : id === 'timer' ? <Slider label="Timer size" min={70} max={130} value={p.timer.size} onChange={v => field('timer','size',v,'timerSize')} /> : slider('size','Size',75,135,100,'%')}
    <details className="home-detail"><summary>Edges & spacing</summary>
    {item.tileShape !== 'circle' && slider('radius','Corners',0,48,id === 'scramble' ? 16 : ['square','diamond'].includes(item.tileShape) ? 0 : p.radius,item.tileShape === 'diamond' ? '%' : 'px')}
    {item.frame !== false && slider('borderWidth','Border width',0,4,1)}
    {id !== 'fluency' && item.tileShape !== 'diamond' && slider('padding','Padding',0,24,8)}
    </details>
    <div className="home-swatches">
      {item.fill !== false && <Swatch label="Fill" value={tile ? p.tiles.colors[tile] : item.background} fallback={p.surfaceColor || (p.darkMode ? '#131b2e' : '#ffffff')}
        onChange={v => tile ? tileFill(v) : set('background',v,'fill')} />}
      {item.frame !== false && <Swatch label="Border" value={item.border} fallback={p.borderColor || '#64748b'} onChange={v => set('border',v,'border')} />}
    </div>
    {item.fill !== false && slider('opacity','Fill opacity',0,100,100,'%')}
    {tile && (allTiles || p.tiles.colors[tile]) && <button onClick={() => tileFill(null)}>Use default tile fill</button>}
  </>;
}

function HomeOverview({ profile: p, editor }) {
  const tiles = p.tiles;
  const update = (key, value, gesture) => editor.change({ ...p, tiles: { ...tiles, [key]: value } }, gesture);
  return <div className="home-options home-overview">
    <small>Tap an element to edit it. Missing data uses examples.</small>
    <div className="home-inline">
      <button onClick={() => editor.select('recentGroup')}>Recent solves</button>
      <button onClick={() => editor.change(resetHomeLayout(p))}>Reset layout</button>
    </div>
    <details className="home-detail"><summary>Tile defaults</summary>
      <Slider label="Tile size" value={tiles.size} min={75} max={135} onChange={v => update('size',v,'tileSize')} />
      <Choice label="Show" options={{ both:'Name and value', name:'Name only', value:'Value only' }}
        value={tiles.showName ? tiles.showValue ? 'both' : 'name' : 'value'}
        onChange={v => editor.change({ ...p, tiles: { ...tiles, showName:v !== 'value', showValue:v !== 'name' } })} />
      {['color','textColor'].map(key => <div className="home-inline" key={key}>
        <Swatch label={key === 'color' ? 'Fill' : 'Text'} value={tiles[key]} fallback={key === 'color' ? p.surfaceColor || THEMES[p.theme].surface || '#131b2e' : p.textColor || (p.darkMode ? '#ffffff' : '#111827')} onChange={v => update(key,v,key)} />
        <button disabled={!tiles[key]} onClick={() => update(key,null)}>Use default</button>
      </div>)}
    </details>
    <details className="home-detail"><summary>Visibility</summary>
      <small>Required items and important alerts stay visible.</small>
      {Object.entries(HOME_ELEMENTS).filter(([id]) => canHide(id)).map(([id,label]) =>
        <Toggle key={id} label={label} checked={!p.home.items[id]?.hidden} onChange={v => editor.change(setVisibility(p,id,v))} />)}
      {tiles.order.map((id,i) => <Toggle key={id} label={'Tile ' + (i+1) + ' · ' + tileLabel(p,id)} checked={tiles.visible.includes(id)}
        onChange={v => editor.change(changeTile(p,v ? 'show' : 'hide',id))} />)}
    </details>
  </div>;
}

export default function HomeEditor({ editor, model, onReturn, cubeView }) {
  const { selected, select, change } = editor;
  const p = model.profile;
  const [scope, setScope] = useState('one');
  const [tab, setTab] = useState('Style');
  const panel = useRef(null);
  const [dockTop, setDockTop] = useState(false);
  const tile = selected.startsWith('tile-') && selected.slice(5);
  const stylingTile = tile && (tab === 'Style' || tab === 'Text');
  const allTiles = stylingTile && scope === 'all';
  const hasData = tile || selected === 'result' || selected === 'recentGroup';
  const tabs = [...(hasData ? ['Data'] : []), 'Style', ...(selected === 'cube' || selected === 'menu' || selected === 'next' || selected === 'previous' ? [] : ['Text']), 'Position'];
  const choices = { '': 'Select an element' };
  for (const [id,label] of Object.entries(HOME_ELEMENTS)) choices[id] = label + (p.home.items[id]?.hidden ? ' (hidden)' : '');
  p.tiles.order.forEach((id,index) => { choices[tileKey(id)] = `Tile ${index + 1} · ${metricFor(p.tiles,id)}${p.tiles.visible.includes(id) ? '' : ' (hidden)'}`; });
  useLayoutEffect(() => {
    setScope('one');
    setTab(hasData ? 'Data' : 'Style');
  }, [selected]);
  useLayoutEffect(() => {
    if (!selected || editor.moving || p.home.items[selected]?.hidden) return;
    const target = document.querySelector('.editing-home [data-picked]');
    if (target && window.innerWidth < 1100) {
      const room = panel.current.getBoundingClientRect().top;
      const rect = target.getBoundingClientRect();
      if (rect.height > room - 24) window.scrollBy(0, rect.top - 12);
      else if (rect.bottom > room - 12 || rect.top < 12) window.scrollBy(0, rect.top + rect.height / 2 - room / 2);
    } else target?.scrollIntoView({ block: 'nearest' });
  }, [selected, editor.moving, p.home.items[selected]?.hidden, p.home.rows.join(), p.tiles.order.join(), p.home.items.chart?.placement, p.home.items[selected]?.size, p.home.items[selected]?.tileShape]);
  function revealOptions(event) {
    const details = event.target;
    if (!details.open || details.tagName !== 'DETAILS') return;
    const list = event.currentTarget;
    const bounds = list.getBoundingClientRect();
    const rect = details.getBoundingClientRect();
    if (rect.bottom > bounds.bottom || rect.top < bounds.top) {
      list.scrollTop += rect.top - bounds.top - 6;
    }
  }
  function reset() {
    if (allTiles) return change(editAllTileStyles(p, 'reset'));
    const items = { ...p.home.items };
    delete items[selected];
    const next = setPosition({ ...p, home: { ...p.home, items } },selected,null);
    if (selected === 'recentGroup') {
      for (const id of Object.keys(items)) if (recentPart(id)) delete items[id];
    }
    if (selected === 'cube' || !selected) next.cubeTexture = DEFAULT_PROFILE.cubeTexture;
    if (selected === 'result' || selected === 'recentGroup') next.tiles = { ...p.tiles, ...recentSettings() };
    if (tile) {
      next.tiles = { ...p.tiles, colors: { ...p.tiles.colors, [tile]: null }, metrics: { ...p.tiles.metrics, [tile]: undefined } };
    }
    const design = themeDesign(p.theme);
    if (selected === 'chart') next.chart = { ...DEFAULT_PROFILE.chart, colors: design.chartColors };
    if (selected === 'timer') next.timer = { ...DEFAULT_PROFILE.timer, font: design.timerFont, size: design.timerSize };
    if (!selected) {
      next.home = { rows: TIMER_ROWS, items: {} };
      next.tiles = DEFAULT_PROFILE.tiles;
      next.chart = { ...DEFAULT_PROFILE.chart, colors: design.chartColors };
      next.timer = { ...DEFAULT_PROFILE.timer, font: design.timerFont, size: design.timerSize };
    }
    change(next);
  }
  if (editor.moving) return <>
    <div className="move-guides" aria-hidden="true" hidden><i /><i /></div>
    <div className="move-handles" hidden>
      <button type="button" data-handle="move" title="Drag to move" aria-label="Move selected element">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3" /></svg>
      </button>
      <button type="button" data-handle="resize" title="Drag to resize" aria-label="Resize selected element">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M5 12V5h7M12 19h7v-7" /></svg>
      </button>
    </div>
    <aside className="move-toolbar" data-top={dockTop} aria-label="Move elements">
      <button aria-label="Move toolbar" title="Move toolbar" onClick={() => setDockTop(!dockTop)}><HomeIcon name="Up" reverse={dockTop} /></button>
      <span>Tap an item</span>
      <button disabled={!editor.canUndo} onClick={editor.undo}>Undo</button>
      <button onClick={editor.cancelMove}>Cancel</button>
      <button onClick={() => editor.setMoving(false)}>Done</button>
    </aside>
  </>;
  return <aside ref={panel} className="home-editor" aria-label="Home screen editor" onPointerUp={editor.finishGesture} onKeyUp={editor.finishGesture} onBlur={editor.finishGesture}>
    <fieldset disabled={model.saving} className="home-controls">
      <div className="home-context"><strong>Home screen</strong><small>{THEMES[p.theme].label}{p.theme === 'neon' && ' · ' + p.neonVariant}</small></div>
      <div className="home-edit-head">
        <Choice label="Edit home" value={selected} options={choices} onChange={select} />
        <button onClick={() => editor.setMoving(true)}>Move</button>
        {selected ? <button aria-label="Close element editor" onClick={() => select('')}><HomeIcon name="Close" /></button> :
          <button disabled={!nextTileId(p.tiles)} onClick={() => { change(changeTile(p,'add')); select(tileKey(nextTileId(p.tiles))); }}>+ Tile</button>}
      </div>
      {selected ? <>
        <nav aria-label="Element options">{tabs.map(name => <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}</nav>
        <div className="home-options" onToggleCapture={revealOptions} key={selected + tab}>
          {stylingTile && <div role="group" aria-label="Apply changes to" className="tile-scope">
            <button type="button" aria-pressed={!allTiles} onClick={() => setScope('one')}>This tile</button>
            <button type="button" aria-pressed={!!allTiles} onClick={() => setScope('all')}>All tiles ({p.tiles.order.length})</button>
          </div>}
          {!tile && !canHide(selected) && <small className="home-required"><HomeIcon name="Lock" />Required · Always visible</small>}
          {canHide(selected) && <Toggle label="Visible" checked={!p.home.items[selected]?.hidden}
            onChange={visible => change(setVisibility(p,selected,visible))} />}
          {selected === 'notice' && <small>Important alerts always stay visible.</small>}
          {recentPart(selected) && p.home.items.recentGroup?.hidden && <button onClick={() => change(setVisibility(p,'recentGroup',true))}>Show Recent solves section</button>}
          <Options allTiles={allTiles} editor={editor} profile={p} tab={tab} cubeView={cubeView} />
        </div>
      </> : <HomeOverview profile={p} editor={editor} />}
      {(model.backgroundError || model.needsSync) && <small role="alert">{model.backgroundError || model.message}</small>}
      <div className="home-actions">
        <button disabled={!editor.canUndo} onClick={editor.undo}>Undo</button>
        <button title={allTiles ? 'Reset all tile styles' : selected ? 'Reset element' : 'Reset all home settings'} onClick={reset}>{allTiles ? 'Reset tiles' : selected ? 'Reset' : 'Reset all'}</button>
        <button onClick={() => { editor.cancel(); onReturn(); }}>Cancel</button>
        <button disabled={model.backgroundLoading} onClick={editor.save}>{model.saving ? 'Saving…' : 'Save'}</button>
      </div>
    </fieldset>
  </aside>;
}
