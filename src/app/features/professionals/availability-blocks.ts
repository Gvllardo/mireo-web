import { TimeBlock } from '../../core/professionals/professional.service';

function timeValue(value: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(\.\d{1,7})?)?$/.exec(value);
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] ?? 0) + Number(match[4] ?? 0) : NaN;
}

export function validTimeBlocks<T extends TimeBlock>(blocks: T[], group: (block: T) => string = () => ''): boolean {
  const sorted = [...blocks].sort((a, b) => group(a).localeCompare(group(b)) || timeValue(a.startTime) - timeValue(b.startTime));
  return blocks.length <= 100 && !sorted.some((block, i) =>
    !Number.isFinite(timeValue(block.startTime)) || !Number.isFinite(timeValue(block.endTime))
    || timeValue(block.startTime) >= timeValue(block.endTime)
    || (i > 0 && group(sorted[i - 1]) === group(block) && timeValue(sorted[i - 1].endTime) > timeValue(block.startTime)));
}
