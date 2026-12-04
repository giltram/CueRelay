export const EMPTY_KEYFRAMES = new Float64Array();

/** Binary range lookup keeps pointer work and rendering local to the viewport. */
export function keyframesBetween(times: Float64Array, start: number, end: number): Float64Array {
  const lower = (value: number, inclusive: boolean) => {
    let left = 0, right = times.length;
    while (left < right) {
      const middle = (left + right) >>> 1;
      if (times[middle] < value || (inclusive && times[middle] === value)) left = middle + 1;
      else right = middle;
    }
    return left;
  };
  return times.subarray(lower(start, false), lower(end, true));
}
