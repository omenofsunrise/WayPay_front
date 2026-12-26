import { useCallback, useEffect, useMemo, useState } from "react";
import styled from "styled-components";
import logo from "../assets/logos/vectorLogo.svg";
import collectionService from "../api/services/collectionService";
import type {
  CollectionCase,
  CollectionCaseDetails,
  CollectionOperator,
} from "../api/types/collection";
import { useAuth } from "../сontext/AuthContext";
import { authStorage } from "../api/utils/auth-storage";

const money = (value: number) =>
  `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value)} ₽`;

const date = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString("ru-RU") : "—";

const errorText = (error: unknown) => {
  const value = error as {
    response?: { data?: { message?: string } | string };
    message?: string;
  };
  if (typeof value.response?.data === "string") return value.response.data;
  return value.response?.data?.message || value.message || "Не удалось выполнить запрос";
};

const CollectionsPage = () => {
  const { authInfo, hasRole } = useAuth();
  const [cases, setCases] = useState<CollectionCase[]>([]);
  const [selected, setSelected] = useState<CollectionCaseDetails | null>(null);
  const [operators, setOperators] = useState<CollectionOperator[]>([]);
  const [search, setSearch] = useState("");
  const [onlyMine, setOnlyMine] = useState(false);
  const [comment, setComment] = useState("");
  const [totalCount, setTotalCount] = useState(0);
  const [totalOverdue, setTotalOverdue] = useState(0);
  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isManager =
    hasRole("админ") || hasRole("директор") || hasRole("суперадмин");
  const isCollector = useMemo(
    () =>
      authInfo?.employee.customRole?.name
        ?.trim()
        .toLowerCase()
        .includes("взыск") === true,
    [authInfo?.employee.customRole?.name]
  );

  const loadCases = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await collectionService.getCases({
        search: search.trim() || undefined,
        pageSize: 100,
        onlyMine,
      });
      setCases(result.items);
      setTotalCount(result.totalCount);
      setTotalOverdue(result.totalOverdueAmount);
      if (selected && !result.items.some((item) => item.creditId === selected.creditId)) {
        setSelected(null);
      }
    } catch (requestError) {
      setError(errorText(requestError));
    } finally {
      setLoading(false);
    }
  }, [onlyMine, search, selected]);

  useEffect(() => {
    const timer = window.setTimeout(loadCases, 250);
    return () => window.clearTimeout(timer);
  }, [loadCases]);

  useEffect(() => {
    if (!isManager) return;
    collectionService.getOperators().then(setOperators).catch(() => setOperators([]));
  }, [isManager]);

  const openCase = async (item: CollectionCase) => {
    setDetailsLoading(true);
    setError(null);
    try {
      setSelected(await collectionService.getCase(item.creditId));
    } catch (requestError) {
      setError(errorText(requestError));
    } finally {
      setDetailsLoading(false);
    }
  };

  const assign = async (employeeId: string) => {
    if (!selected) return;
    try {
      await collectionService.assign(
        selected.creditId,
        employeeId ? Number(employeeId) : null
      );
      const updated = await collectionService.getCase(selected.creditId);
      setSelected(updated);
      await loadCases();
    } catch (requestError) {
      setError(errorText(requestError));
    }
  };

  const addComment = async () => {
    if (!selected || !comment.trim()) return;
    try {
      const created = await collectionService.addComment(
        selected.creditId,
        comment.trim()
      );
      setSelected({
        ...selected,
        comments: [created, ...selected.comments],
      });
      setComment("");
    } catch (requestError) {
      setError(errorText(requestError));
    }
  };

  const logout = () => {
    authStorage.clear();
    window.location.href = "/auth";
  };

  if (!isManager && !isCollector) {
    return <AccessDenied>Нет доступа к системе взысканий</AccessDenied>;
  }

  return (
    <Page>
      <Header>
        <Brand>
          <img src={logo} alt="WayPay" />
          <div>
            <strong>Взыскания</strong>
            <span>{authInfo?.employee.fullName}</span>
          </div>
        </Brand>
        <LogoutButton onClick={logout}>Выйти</LogoutButton>
      </Header>

      <Summary>
        <SummaryCard><span>Должников в работе</span><b>{totalCount}</b></SummaryCard>
        <SummaryCard><span>Общая просрочка</span><b>{money(totalOverdue)}</b></SummaryCard>
      </Summary>

      <Toolbar>
        <SearchInput
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Поиск по ФИО телефону или номеру договора"
        />
        {isManager && (
          <MineLabel>
            <input
              type="checkbox"
              checked={onlyMine}
              onChange={(event) => setOnlyMine(event.target.checked)}
            />
            Только мои
          </MineLabel>
        )}
      </Toolbar>

      {error && <ErrorBox>{error}</ErrorBox>}

      <Workspace>
        <CaseList>
          {loading ? (
            <Empty>Загрузка...</Empty>
          ) : cases.length === 0 ? (
            <Empty>Нет назначенных просроченных договоров</Empty>
          ) : (
            cases.map((item) => (
              <CaseCard
                key={item.creditId}
                $active={selected?.creditId === item.creditId}
                onClick={() => openCase(item)}
              >
                <CaseTop>
                  <div><strong>{item.clientFullName}</strong><small>Договор №{item.creditId}</small></div>
                  <Days>{item.overdueDays} дн.</Days>
                </CaseTop>
                <Phone href={`tel:${item.clientPhone}`} onClick={(event) => event.stopPropagation()}>
                  {item.clientPhone}
                </Phone>
                <Amounts>
                  <div><span>Просрочка</span><b>{money(item.overdueAmount)}</b></div>
                  <div><span>Остаток</span><b>{money(item.remainingAmount)}</b></div>
                </Amounts>
                <Assigned>{item.assignedEmployeeName || "Не назначен"}</Assigned>
              </CaseCard>
            ))
          )}
        </CaseList>

        <Details>
          {detailsLoading ? (
            <Empty>Загрузка карточки...</Empty>
          ) : !selected ? (
            <Empty>Выберите клиента слева</Empty>
          ) : (
            <>
              <DetailsTitle>
                <div><h2>{selected.clientFullName}</h2><span>Договор №{selected.creditId}</span></div>
                <Debt>{money(selected.overdueAmount)}</Debt>
              </DetailsTitle>

              <InfoGrid>
                <Info><span>Телефон</span><a href={`tel:${selected.clientPhone}`}>{selected.clientPhone}</a></Info>
                <Info><span>Общий остаток</span><b>{money(selected.remainingAmount)}</b></Info>
                <Info><span>Просрочка с</span><b>{date(selected.oldestOverdueDate)}</b></Info>
                <Info><span>Последняя оплата</span><b>{date(selected.lastPaymentDate)} {selected.lastPaymentAmount ? `· ${money(selected.lastPaymentAmount)}` : ""}</b></Info>
                <Info $wide><span>Адрес</span><b>{selected.registrationAddress || "Не указан"}</b></Info>
              </InfoGrid>

              {isManager && (
                <Assignment>
                  <label htmlFor="collector">Ответственный</label>
                  <select
                    id="collector"
                    value={selected.assignedEmployeeId ?? ""}
                    onChange={(event) => assign(event.target.value)}
                  >
                    <option value="">Не назначен</option>
                    {operators.map((operator) => (
                      <option key={operator.id} value={operator.id}>{operator.fullName}</option>
                    ))}
                  </select>
                </Assignment>
              )}

              <SectionTitle>Просроченные платежи</SectionTitle>
              <Rows>
                {selected.overdueSchedules.map((schedule) => (
                  <Row key={schedule.id}><span>{date(schedule.date)}</span><b>{money(schedule.amount)}</b></Row>
                ))}
              </Rows>

              <SectionTitle>История оплат</SectionTitle>
              <Rows>
                {selected.payments.length === 0 ? <Muted>Оплат ещё не было</Muted> : selected.payments.map((payment) => (
                  <Row key={payment.id}><span>{date(payment.date)}</span><b>{money(payment.amount)}</b></Row>
                ))}
              </Rows>

              <SectionTitle>Комментарии</SectionTitle>
              <CommentForm>
                <textarea
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  placeholder="Результат звонка или договорённость с клиентом"
                />
                <button onClick={addComment} disabled={!comment.trim()}>Добавить</button>
              </CommentForm>
              <Comments>
                {selected.comments.map((item) => (
                  <Comment key={item.id}>
                    <div><b>{item.employeeName}</b><time>{new Date(item.createdAt).toLocaleString("ru-RU")}</time></div>
                    <p>{item.content}</p>
                  </Comment>
                ))}
              </Comments>
            </>
          )}
        </Details>
      </Workspace>
    </Page>
  );
};

const Page = styled.main`min-height:100vh;background:#f5f8f8;padding:24px 32px 40px;color:#172426;box-sizing:border-box;@media(max-width:800px){padding:16px}`;
const Header = styled.header`display:flex;align-items:center;justify-content:space-between;max-width:1500px;margin:0 auto 24px;`;
const Brand = styled.div`display:flex;align-items:center;gap:16px;img{width:132px;height:auto}div{display:flex;flex-direction:column;border-left:1px solid #d5dfdf;padding-left:16px}strong{font-size:22px}span{font-size:13px;color:#6b797b;margin-top:3px}`;
const LogoutButton = styled.button`border:1px solid #cbd7d8;background:white;border-radius:10px;padding:10px 18px;cursor:pointer;color:#425153;`;
const Summary = styled.div`display:grid;grid-template-columns:repeat(2,minmax(220px,1fr));gap:16px;max-width:1500px;margin:0 auto 16px;`;
const SummaryCard = styled.div`background:white;border:1px solid #e0e8e8;border-radius:16px;padding:18px 22px;display:flex;justify-content:space-between;align-items:center;box-shadow:0 5px 18px rgba(24,65,69,.05);span{color:#6a7779}b{font-size:22px;color:#078c94}`;
const Toolbar = styled.div`max-width:1500px;margin:0 auto 16px;display:flex;gap:18px;align-items:center;`;
const SearchInput = styled.input`flex:1;border:1px solid #cfdbdc;border-radius:12px;background:white;padding:13px 16px;font-size:15px;outline:none;&:focus{border-color:#078c94}`;
const MineLabel = styled.label`display:flex;align-items:center;gap:8px;white-space:nowrap;color:#425153;`;
const ErrorBox = styled.div`max-width:1500px;margin:0 auto 16px;background:#fff0f0;color:#b53131;border-radius:10px;padding:12px 16px;`;
const Workspace = styled.div`max-width:1500px;margin:0 auto;display:grid;grid-template-columns:minmax(340px,440px) 1fr;gap:18px;align-items:start;@media(max-width:900px){grid-template-columns:1fr}`;
const CaseList = styled.section`display:flex;flex-direction:column;gap:10px;max-height:calc(100vh - 250px);overflow:auto;padding-right:4px;`;
const CaseCard = styled.button<{ $active:boolean }>`text-align:left;border:1px solid ${({$active})=>$active?"#078c94":"#e0e8e8"};background:${({$active})=>$active?"#edfafa":"white"};border-radius:14px;padding:16px;cursor:pointer;box-shadow:0 4px 14px rgba(24,65,69,.04);`;
const CaseTop = styled.div`display:flex;justify-content:space-between;gap:12px;strong{display:block;font-size:16px}small{display:block;color:#7b888a;margin-top:4px}`;
const Days = styled.span`background:#fff0ed;color:#d34c3e;border-radius:20px;padding:6px 10px;font-size:12px;white-space:nowrap;height:max-content;`;
const Phone = styled.a`display:inline-block;color:#078c94;text-decoration:none;margin:12px 0;`;
const Amounts = styled.div`display:grid;grid-template-columns:1fr 1fr;gap:10px;border-top:1px solid #edf1f1;padding-top:12px;div{display:flex;flex-direction:column;gap:3px}span{font-size:12px;color:#7a8788}b{font-size:15px}`;
const Assigned = styled.div`font-size:12px;color:#627173;margin-top:12px;`;
const Details = styled.section`background:white;border:1px solid #e0e8e8;border-radius:16px;padding:24px;min-height:560px;box-shadow:0 5px 18px rgba(24,65,69,.05);`;
const DetailsTitle = styled.div`display:flex;justify-content:space-between;gap:20px;border-bottom:1px solid #e8eeee;padding-bottom:18px;h2{margin:0 0 5px;font-size:24px}span{color:#778486}`;
const Debt = styled.b`font-size:25px;color:#d84c42;white-space:nowrap;`;
const InfoGrid = styled.div`display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:18px 0;`;
const Info = styled.div<{ $wide?:boolean }>`grid-column:${({$wide})=>$wide?"1 / -1":"auto"};background:#f7f9f9;border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:5px;span{font-size:12px;color:#778486}a{color:#078c94;text-decoration:none}`;
const Assignment = styled.div`display:flex;align-items:center;gap:12px;background:#eef8f8;border-radius:10px;padding:12px 14px;margin-bottom:20px;label{font-weight:600}select{margin-left:auto;min-width:220px;border:1px solid #c7d7d8;border-radius:8px;padding:9px;background:white}`;
const SectionTitle = styled.h3`font-size:16px;margin:22px 0 10px;`;
const Rows = styled.div`border:1px solid #e5ebeb;border-radius:10px;overflow:hidden;`;
const Row = styled.div`display:flex;justify-content:space-between;padding:10px 12px;border-bottom:1px solid #edf1f1;&:last-child{border-bottom:0}`;
const Muted = styled.div`padding:12px;color:#7b888a;`;
const CommentForm = styled.div`display:flex;gap:10px;textarea{flex:1;min-height:74px;resize:vertical;border:1px solid #cedadb;border-radius:10px;padding:10px;font:inherit}button{align-self:flex-end;border:0;border-radius:9px;background:#078c94;color:white;padding:11px 18px;cursor:pointer;&:disabled{opacity:.45;cursor:default}}`;
const Comments = styled.div`display:flex;flex-direction:column;gap:10px;margin-top:14px;`;
const Comment = styled.article`background:#f7f9f9;border-radius:10px;padding:12px;div{display:flex;justify-content:space-between;gap:10px}time{font-size:12px;color:#7d898a}p{margin:8px 0 0;white-space:pre-wrap}`;
const Empty = styled.div`display:flex;align-items:center;justify-content:center;min-height:180px;color:#7b888a;text-align:center;padding:20px;`;
const AccessDenied = styled(Empty)`min-height:100vh;background:#f5f8f8;font-size:18px;`;

export default CollectionsPage;
