// The standard Indian veg / non-veg symbol.
export function VegMark({ veg }: { veg: boolean }) {
  return (
    <span className={`veg-mark ${veg ? 'veg' : 'nonveg'}`} role="img" aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'} title={veg ? 'Vegetarian' : 'Non-vegetarian'}>
      <span />
    </span>
  );
}
