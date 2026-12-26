import { useCallback, useEffect, useState } from "react";
import styled from "styled-components";
import collectionService from "../api/services/collectionService";
import type { Collector, CollectionSchedule } from "../api/types/collection";
import { useAuth } from "../сontext/AuthContext";

const money = (v: number) => `${new Intl.NumberFormat("ru-RU").format(v)} ₽`;
const day = (v: string) => new Date(v).toLocaleDateString("ru-RU");
const message = (e: unknown) => (e as any)?.response?.data?.message || "Не удалось выполнить действие";

export default function CollectionsPage() {
  const { hasRole, hasPermission } = useAuth();
  const isDirector = hasRole("директор") || hasRole("суперадмин");
  const allowed = isDirector || hasPermission("COLLECTION_OPERATOR");
  const [rows, setRows] = useState<CollectionSchedule[]>([]);
  const [collectors, setCollectors] = useState<Collector[]>([]);
  const [search, setSearch] = useState("");
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ id: 0, fullName: "", phone: "" });

  const load = useCallback(async () => {
    if (!allowed) return;
    try {
      const [schedules, people] = await Promise.all([
        collectionService.getSchedules({ search: search || undefined, pageSize: 100 }),
        collectionService.getCollectors(),
      ]);
      setRows(schedules.items); setTotal(schedules.totalOverdueAmount); setCollectors(people); setError("");
    } catch (e) { setError(message(e)); }
  }, [allowed, search]);

  useEffect(() => { const id = window.setTimeout(load, 250); return () => clearTimeout(id); }, [load]);

  const assign = async (row: CollectionSchedule, value: string) => {
    try {
      value ? await collectionService.assign(row.scheduleId, Number(value)) : await collectionService.revoke(row.scheduleId);
      await load();
    } catch (e) { setError(message(e)); }
  };
  const saveCollector = async () => {
    try {
      const value = { fullName: form.fullName.trim(), phone: form.phone.trim() };
      form.id ? await collectionService.updateCollector(form.id, value) : await collectionService.createCollector(value);
      setForm({ id: 0, fullName: "", phone: "" }); await load();
    } catch (e) { setError(message(e)); }
  };
  const removeCollector = async (id: number) => {
    if (!confirm("Удалить взыскателя и отозвать его назначения?")) return;
    try { await collectionService.deleteCollector(id); await load(); } catch (e) { setError(message(e)); }
  };

  if (!allowed) return <Empty>Нет доступа к разделу взысканий</Empty>;
  return <Page>
    <Title><div><h1>Взыскания</h1><p>Просроченные платежи и назначение взыскателей</p></div><b>{money(total)}</b></Title>
    {error && <Error>{error}</Error>}
    {isDirector && <Panel><h2>Взыскатели</h2>
      <Form><input placeholder="ФИО" value={form.fullName} onChange={e => setForm({ ...form, fullName: e.target.value })}/>
        <input placeholder="Номер телефона" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })}/>
        <button onClick={saveCollector}>{form.id ? "Сохранить" : "Добавить"}</button></Form>
      <Chips>{collectors.map(c => <Chip key={c.id}><span><b>{c.fullName}</b><small>{c.phone}</small></span>
        <button onClick={() => setForm({ id: c.id, fullName: c.fullName, phone: c.phone })}>Изменить</button>
        <button onClick={() => removeCollector(c.id)}>Удалить</button></Chip>)}</Chips>
    </Panel>}
    <Panel><Toolbar><h2>Просроченные платежи</h2><input placeholder="Поиск по клиенту телефону или договору" value={search} onChange={e => setSearch(e.target.value)}/></Toolbar>
      <Table><thead><tr><th>Клиент</th><th>Договор</th><th>Дата</th><th>Просрочка</th><th>Комментарий</th><th>Взыскатель</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.scheduleId}><td><b>{row.clientFullName}</b><small>{row.clientPhone}</small></td><td>№ {row.creditId}</td><td>{day(row.paymentDate)}<small>{row.overdueDays} дн.</small></td><td>{money(row.paymentAmount)}</td><td>{row.scheduleComment || row.scheduleUserComment || "—"}</td><td><select value={row.collectorId ?? ""} onChange={e => assign(row, e.target.value)}><option value="">Не направлен</option>{collectors.map(c => <option key={c.id} value={c.id}>{c.fullName}</option>)}</select></td></tr>)}</tbody></Table>
      {!rows.length && <Empty>Просроченных платежей нет</Empty>}
    </Panel>
  </Page>;
}
const Page=styled.div`padding:28px;display:grid;gap:20px;color:#20242a;`;
const Title=styled.div`display:flex;justify-content:space-between;align-items:end;h1{margin:0;font-size:30px}p{margin:6px 0 0;color:#737982}b{font-size:24px;color:#078b91}`;
const Panel=styled.section`background:#fff;border-radius:16px;padding:20px;box-shadow:0 5px 24px #1d29390d;h2{margin:0 0 16px}`;
const Form=styled.div`display:flex;gap:10px;margin-bottom:14px;input{flex:1}button{background:#078b91;color:#fff}`;
const Chips=styled.div`display:flex;gap:10px;flex-wrap:wrap`;
const Chip=styled.div`border:1px solid #e4e7eb;border-radius:10px;padding:10px;display:flex;gap:10px;align-items:center;span{display:grid;min-width:210px}small{color:#737982}button{border:0;background:none;color:#078b91}`;
const Toolbar=styled.div`display:flex;justify-content:space-between;gap:20px;input{width:360px}`;
const Table=styled.table`width:100%;border-collapse:collapse;th,td{text-align:left;padding:13px;border-bottom:1px solid #edf0f2;vertical-align:top}th{color:#737982;font-weight:500}td small{display:block;color:#737982;margin-top:4px}select{min-width:190px}@media(max-width:900px){display:block;overflow-x:auto;white-space:nowrap}`;
const Error=styled.div`padding:12px;border-radius:8px;background:#fff0f0;color:#c43b3b`;
const Empty=styled.div`padding:32px;text-align:center;color:#737982`;
