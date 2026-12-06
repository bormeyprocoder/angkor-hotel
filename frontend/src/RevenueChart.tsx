import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

type RevenueMonth = { month: string; income: number; expenses: number }

const formatMoney = (value: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value)

export default function RevenueChart({ data }: { data: RevenueMonth[] }) {
  return (
    <ResponsiveContainer width="100%" height={210}>
      <BarChart data={data} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
        <CartesianGrid stroke="#eeeae1" vertical={false} />
        <XAxis dataKey="month" tickFormatter={(value: string) => value.slice(5)} tickLine={false} axisLine={false} />
        <YAxis tickFormatter={(value: number) => `$${value}`} tickLine={false} axisLine={false} />
        <Tooltip formatter={(value) => formatMoney(Number(value))} />
        <Bar dataKey="income" name="Income" fill="#c9a45c" radius={[4, 4, 0, 0]} />
        <Bar dataKey="expenses" name="Expenses" fill="#b9c3cf" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}
