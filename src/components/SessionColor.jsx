import { useState } from 'react';
import { colors } from '../domain/sessions.js';
import { hexColor, toHex, toHSV } from '../domain/sessionColor.js';
import HomeIcon from './HomeIcon.jsx';

const clamp = x => Math.max(0,Math.min(1,x));

export default function SessionColor({ value, onChange }) {
  const [open,setOpen] = useState(!colors.includes(value));
  const [hsv,setHSV] = useState(()=>toHSV(value));
  const [text,setText] = useState(value.toUpperCase());
  const {h,s,v} = hsv;
  const preview = toHex(hsv);
  function update(next) {
    const hex = toHex(next);
    setHSV(next);
    setText(hex.toUpperCase());
    onChange(hex);
  }
  function point(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    update({h,s:clamp((e.clientX-rect.left)/rect.width),v:clamp(1-(e.clientY-rect.top)/rect.height)});
  }
  function adjust(e) {
    const step = e.shiftKey ? .1 : .01;
    const changes = { ArrowLeft:{s:clamp(s-step)}, ArrowRight:{s:clamp(s+step)},
      ArrowUp:{v:clamp(v+step)}, ArrowDown:{v:clamp(v-step)} };
    if (!Object.hasOwn(changes,e.key)) return;
    e.preventDefault();
    update({...hsv,...changes[e.key]});
  }
  return <>
    <strong>Color</strong>
    <div className="session-choices color-presets">
      {colors.map((color,i)=><button key={color} aria-label={['Purple','Blue','Green','Yellow','Red','Pink'][i]}
        aria-pressed={color===value} onClick={()=>{update(toHSV(color));setOpen(false);}}>
        <i style={{background:color}}>{color===value && <HomeIcon name="Check"/>}</i>
      </button>)}
      <button className="custom-swatch" aria-label="Custom color" aria-expanded={open} aria-pressed={!colors.includes(value)}
        onClick={()=>{if (!value) update(hsv);setOpen(!open);}}>
        <i style={!colors.includes(value)?{background:preview}:undefined}><HomeIcon name={colors.includes(value)?'Plus':'Check'}/></i>
      </button>
    </div>
    {open && <div className="session-picker">
      <div className="session-spectrum" style={{backgroundColor:'hsl('+h+' 100% 50%)'}}
        role="slider" aria-label="Saturation and brightness" aria-valuenow={Math.round(s*100)}
        aria-valuetext={Math.round(s*100)+'% saturation, '+Math.round(v*100)+'% brightness'}
        title="Left and right adjust saturation, up and down adjust brightness" tabIndex={0} onKeyDown={adjust}
        onPointerDown={e=>{if(e.isPrimary && e.button===0){e.currentTarget.setPointerCapture(e.pointerId);point(e);}}}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))point(e);}}>
        <i style={{left:s*100+'%',top:(1-v)*100+'%',background:preview}}/>
      </div>
      <input type="range" className="session-hue" aria-label="Hue" min="0" max="360" step="0.1" value={h}
        onChange={e=>update({...hsv,h:Number(e.target.value)})}/>
      <label><i style={{background:preview}}/><input type="text" aria-label="HEX color" autoComplete="off" spellCheck={false}
        placeholder="#A78BFA" value={text} aria-invalid={!value} onChange={e=>{
          const raw=e.target.value;
          const hex=hexColor(raw);
          setText(raw);
          if(hex) setHSV(toHSV(hex));
          onChange(hex);
        }} onBlur={()=>{if(value)setText(value.toUpperCase());}}/></label>
      {!value && <small role="alert">Enter six hex digits, e.g. #A78BFA.</small>}
    </div>}
  </>;
}
