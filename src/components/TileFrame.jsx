export default function TileFrame({ shape, radius = 0 }) {
  if (shape !== 'diamond') return null;
  return <svg className="diamond-frame" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
    <rect x="14.645" y="14.645" width="70.71" height="70.71" rx={radius * .7071}
      transform="rotate(45 50 50)" vectorEffect="non-scaling-stroke" />
  </svg>;
}
