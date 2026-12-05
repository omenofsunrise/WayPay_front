import { useEffect, useMemo, useState } from "react";
import styled from "styled-components";
import subscriptionService, {
  type BillingProduct,
  type ProductOption,
  type WalletInfo,
} from "../api/services/subscriptionService";
import ProfileHeader from "../components/Subscription/ProfileHeader";
import { useAuth } from "../сontext/AuthContext";

const money = (value: number) => new Intl.NumberFormat("ru-RU").format(value) + " ₽";

const optionTitle = (option: ProductOption) => {
  if (option.ones) return `${option.ones} ${option.ones === 1 ? "заявка" : "заявки"}`;
  const months = Math.max(1, Math.round((option.days || 30) / 30));
  return `${months} ${months === 1 ? "месяц" : months < 5 ? "месяца" : "месяцев"}`;
};

export default function UnifiedBillingPage() {
  const { authInfo, refresh } = useAuth();
  const [wallet, setWallet] = useState<WalletInfo | null>(null);
  const [products, setProducts] = useState<BillingProduct[]>([]);
  const [amount, setAmount] = useState("5000");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = async () => {
    setError("");
    try {
      const [walletData, productData] = await Promise.all([
        subscriptionService.getWallet(),
        subscriptionService.getProducts(),
      ]);
      setWallet(walletData);
      setProducts(productData);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось загрузить данные оплаты");
    }
  };

  useEffect(() => { void load(); }, []);

  const sortedOperations = useMemo(
    () => [...(wallet?.operations || [])].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [wallet]
  );

  const topUp = async () => {
    const value = Number(amount.replace(/\s/g, ""));
    if (!Number.isFinite(value) || value < 100) {
      setError("Минимальная сумма пополнения — 100 ₽");
      return;
    }
    setBusy("top-up");
    setError("");
    try {
      const result = await subscriptionService.topUpWallet(value);
      window.location.href = result.paymentUrl;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось начать пополнение");
      setBusy(null);
    }
  };

  const purchase = async (product: BillingProduct, option: ProductOption) => {
    if ((wallet?.balance || 0) < option.cost) {
      setError(`Недостаточно средств. Пополните счёт минимум на ${money(option.cost - (wallet?.balance || 0))}`);
      return;
    }
    const key = `${product.code}-${option.days || option.ones}`;
    setBusy(key);
    setError("");
    try {
      await subscriptionService.purchaseFromWallet(product, option);
      await Promise.all([load(), refresh()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось оплатить продукт");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Page>
      <Shell>
        <ProfileHeader name={authInfo?.employee.fullName} phone={authInfo?.employee.phone} />
        <Heading>
          <div><h1>Оплата продуктов</h1><p>Один баланс для всех сервисов WayPay</p></div>
          <Balance><span>Общий баланс</span><strong>{wallet ? money(wallet.balance) : "—"}</strong></Balance>
        </Heading>

        {authInfo?.employee.licenceActive === false && (
          <Notice>Срок доступа к WayPay CRM истёк. Пополните общий баланс и оплатите нужный период.</Notice>
        )}
        {error && <ErrorBox>{error}</ErrorBox>}

        <Grid>
          <Card>
            <h2>Пополнить счёт</h2>
            <p>Средства можно использовать для любого доступного продукта.</p>
            <AmountRow><input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} /><span>₽</span></AmountRow>
            <PrimaryButton disabled={busy !== null} onClick={topUp}>{busy === "top-up" ? "Подождите…" : "Перейти к оплате"}</PrimaryButton>
          </Card>

          <Products>
            {products.map((product) => (
              <ProductCard key={product.code}>
                <h2>{product.name}</h2><p>{product.description}</p>
                <Options>
                  {product.options.map((option) => {
                    const key = `${product.code}-${option.days || option.ones}`;
                    return <Option key={key}>
                      <div><b>{optionTitle(option)}</b><span>{money(option.cost)}</span></div>
                      <BuyButton disabled={busy !== null} onClick={() => purchase(product, option)}>{busy === key ? "Оплата…" : "Оплатить"}</BuyButton>
                    </Option>;
                  })}
                </Options>
              </ProductCard>
            ))}
          </Products>
        </Grid>

        <History>
          <h2>История общего счёта</h2>
          {sortedOperations.length === 0 ? <Empty>Операций пока нет</Empty> : sortedOperations.map((operation) => (
            <HistoryRow key={operation.id}>
              <div><b>{operation.description}</b><span>{new Date(operation.createdAt).toLocaleString("ru-RU")}</span></div>
              <HistoryAmount $positive={operation.amount > 0}>{operation.amount > 0 ? "+" : ""}{money(operation.amount)}</HistoryAmount>
            </HistoryRow>
          ))}
        </History>
      </Shell>
    </Page>
  );
}

const Page = styled.div`min-height:100vh;background:#f5f8fa;padding:0 24px 48px;color:#172033;`;
const Shell = styled.div`max-width:1180px;margin:0 auto;`;
const Heading = styled.div`display:flex;justify-content:space-between;align-items:center;gap:24px;margin:30px 0;h1{margin:0 0 6px;font-size:30px}p{margin:0;color:#718096}@media(max-width:700px){align-items:stretch;flex-direction:column}`;
const Balance = styled.div`min-width:260px;padding:20px 24px;border-radius:16px;background:#087d88;color:white;display:flex;flex-direction:column;gap:6px;span{opacity:.82;font-size:13px}strong{font-size:28px}`;
const Notice = styled.div`padding:14px 18px;margin-bottom:20px;border:1px solid #f3c6c6;border-radius:12px;background:#fff3f3;color:#b42318;`;
const ErrorBox = styled(Notice)`border-color:#f0d39a;background:#fff8e8;color:#8a5a00;`;
const Grid = styled.div`display:grid;grid-template-columns:340px 1fr;gap:20px;align-items:start;@media(max-width:850px){grid-template-columns:1fr}`;
const Card = styled.section`padding:24px;border:1px solid #e1e8ef;border-radius:16px;background:white;h2{margin:0 0 8px}p{margin:0 0 22px;color:#718096;font-size:14px}`;
const Products = styled.div`display:grid;gap:16px;`;
const ProductCard = styled(Card)`p{margin-bottom:18px}`;
const AmountRow = styled.div`display:flex;align-items:center;border:1px solid #cbd5e1;border-radius:10px;margin-bottom:12px;input{width:100%;padding:13px;border:0;outline:0;font:inherit;background:transparent}span{padding-right:14px;color:#526074}`;
const PrimaryButton = styled.button`width:100%;padding:13px;border:0;border-radius:10px;background:#087d88;color:white;font:inherit;cursor:pointer;&:disabled{opacity:.55;cursor:default}`;
const Options = styled.div`display:grid;gap:10px;`;
const Option = styled.div`display:flex;align-items:center;justify-content:space-between;gap:14px;padding:12px 14px;border:1px solid #e1e8ef;border-radius:10px;div{display:flex;flex-direction:column;gap:3px}span{color:#087d88;font-weight:600}`;
const BuyButton = styled.button`padding:9px 16px;border:1px solid #087d88;border-radius:8px;background:white;color:#087d88;cursor:pointer;&:hover{background:#edfafa}&:disabled{opacity:.5}`;
const History = styled(Card)`margin-top:20px;`;
const HistoryRow = styled.div`display:flex;justify-content:space-between;gap:16px;padding:14px 0;border-top:1px solid #edf1f4;div{display:flex;flex-direction:column;gap:4px}span{font-size:13px;color:#718096}`;
const HistoryAmount = styled.strong<{ $positive:boolean }>`color:${p=>p.$positive?"#16845b":"#b42318"};white-space:nowrap;`;
const Empty = styled.div`padding:20px 0;color:#718096;`;
