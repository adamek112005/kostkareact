import { useState } from 'react';
import { buildVisualCubeUrl, renderOllSvg, renderPllSvg, renderF2lDiagramSvg } from '../domain/diagrams.js';

function CaseImage({ set, item }) {
  const [failed, setFailed] = useState(false);
  if (item.id === 'other') return <div className="case-image-placeholder" aria-label="Other cases">?</div>;
  if (failed || !item.algs.length || !navigator.onLine) {
    const svg = set === 'OLL' ? renderOllSvg(item.id, 90) : set === 'PLL' ? renderPllSvg(item.id, 90) : renderF2lDiagramSvg(item.id, 90);
    return <span role="img" aria-label={`${set} ${item.id}`} dangerouslySetInnerHTML={{ __html: svg }} />;
  }
  return <img width="90" height="90" loading="lazy" decoding="async" src={buildVisualCubeUrl(set, item.algs[0], 90, item.id)} alt={`${set} ${item.id}`} onError={() => setFailed(true)} />;
}


export default CaseImage;
