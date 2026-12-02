import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatRupiah } from '../../utils/currency';

export interface SavingsGrowthPoint {
  date: string;
  label: string;
  added: number;
  cumulative: number;
  target: number;
}

interface SavingsGrowthChartProps {
  data: SavingsGrowthPoint[];
  targetAmount: number;
}

export function SavingsGrowthChart({ data, targetAmount }: SavingsGrowthChartProps) {
  if (data.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center border border-dashed border-[#E9E9E7] bg-[#F7F7F5] text-[13px] text-[#787774] dark:border-[#343434] dark:bg-[#202020] dark:text-[#9B9B9B]">
        Belum ada setoran valid untuk menampilkan grafik perkembangan tabungan.
      </div>
    );
  }

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E9E9E7" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: '#787774' }}
            axisLine={{ stroke: '#E9E9E7' }}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: '#787774' }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => {
              const num = Number(v);
              if (num >= 1000000) return `${(num / 1000000).toFixed(1)}jt`;
              if (num >= 1000) return `${Math.round(num / 1000)}rb`;
              return String(num);
            }}
          />
          <Tooltip
            formatter={(val, name) => [
              formatRupiah(Number(val ?? 0)),
              name === 'cumulative' ? 'Total Terkumpul' : 'Setoran',
            ]}
            contentStyle={{
              borderRadius: '2px',
              borderColor: '#E9E9E7',
              fontSize: '12px',
            }}
          />
          <ReferenceLine
            y={targetAmount}
            stroke="#448361"
            strokeDasharray="4 4"
            label={{
              value: 'Target',
              position: 'insideTopRight',
              fill: '#448361',
              fontSize: 11,
            }}
          />
          <Area
            type="monotone"
            dataKey="cumulative"
            name="cumulative"
            stroke="#E87932"
            strokeWidth={2}
            fill="#E87932"
            fillOpacity={0.14}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
