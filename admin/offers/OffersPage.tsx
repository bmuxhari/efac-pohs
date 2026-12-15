/* Offers, from Supabase: the ways customers save —
   bill offers (e.g. 5% off from ₹999), star rewards (one star a big enough order; the reward is a beverage if all those orders were big, or else a dessert), and the treat wheel for big orders.
   Owners and managers can change them; the customer site follows within 30 seconds. The numbers are this month's real orders. */
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { ChevronDown, Disc3, Gift, Pencil, Percent, Plus, Star, TicketPercent, Trash2, X } from "lucide-react";
import { StatCard, StatCardRow } from "../components/StatCard";
import { SectionCard } from "../components/SectionCard";
import { DataTable } from "../components/DataTable";
import { RowActionsMenu } from "../components/RowActionsMenu";
import { ToggleSwitch } from "../components/ToggleSwitch";
import { AdminButton } from "../components/AdminButton";
import { AdminModal, FormField, ModalSection, formInputClass, formTwoColumnClass } from "../components/AdminModal";
import { useAdminToast } from "../components/useAdminToast";
import { rupees } from "../sample-data/sampleCafeHistory";
import { loyaltyRules, wheelPrizes, WHEEL_SLICES } from "../../menu-data.js";
import { canChangeMenu, useStaffMember } from "../supabase/useAdminSession";
import { problemMessage } from "../supabase/adminSupabaseRequests";
import {
  isTreatInStock, removeBillOffer, saveBillOffer, saveStarRules, saveTreatWheel, setBillOfferOn, useOffersData,
  type BillOffer, type MenuProduct, type OffersData, type StarRules, type TreatWheel,
} from "./useOffersData";
import styles from "./OffersPage.module.css";

const wholeNumberIn = (text: string, min: number, max: number) => {
  const value = Number(text);
  return text.trim() !== "" && Number.isInteger(value) && value >= min && value <= max ? value : null;
};

export function OffersPage() {
  const { state, reload } = useOffersData();
  if (state.status === "loading") return <p className={styles["offers-status-message"]} role="status">Loading offers…</p>;
  if (state.status === "problem") {
    return (
      <div className={styles["offers-status-message"]} role="alert">
        <p>We couldn't load the offers. {state.message}</p>
        <AdminButton variant="secondary" onClick={() => void reload()}>Try again</AdminButton>
      </div>
    );
  }
  return <OffersEditor offers={state.offers} reload={reload} />;
}

function OffersEditor({ offers, reload }: { offers: OffersData; reload: () => Promise<void> }) {
  const { billOffers, starRules, treatWheel, menuProducts, ordersThisMonth } = offers;
  const isInStock = (prize: string) => isTreatInStock(prize, treatWheel.prizeItemIds, menuProducts);
  const thisWeek: string[] = wheelPrizes(Date.now(), treatWheel.prizes, isInStock);
  const canEdit = canChangeMenu(useStaffMember());
  const [offerBeingEdited, setOfferBeingEdited] = useState<BillOffer | "new" | null>(null);
  const [isStarRulesOpen, setIsStarRulesOpen] = useState(false);
  const [isWheelOpen, setIsWheelOpen] = useState(false);
  const [busyKey, setBusyKey] = useState(""); // what is being saved right now, so it can't be pressed twice
  const { toast, showToast } = useAdminToast();

  const sortedOffers = [...billOffers].sort((a, b) => a.minSpend - b.minSpend);

  // Runs one save: shows the problem if it fails, otherwise the done message, then fetches everything again
  async function runSave(key: string, save: () => Promise<void>, doneMessage: string) {
    if (busyKey) return false;
    setBusyKey(key);
    try {
      await save();
      await reload();
      showToast(doneMessage);
      return true;
    } catch (problem) {
      showToast(problemMessage(problem), "error");
      return false;
    } finally {
      setBusyKey("");
    }
  }
  async function saveOffer(offer: BillOffer) {
    if (await runSave("offer", () => saveBillOffer(offer), `${offer.percent}% off from ${rupees(offer.minSpend)} saved`)) setOfferBeingEdited(null);
  }

  return (
    <>
      {!canEdit && <p className={styles["offers-read-only-note"]}>You can look at the offers here. Only the owner or a manager can change them.</p>}

      <StatCardRow>
        <StatCard label="Discounts given" value={rupees(ordersThisMonth.reduce((sum, order) => sum + order.discount + order.drinkOff + order.dessertOff, 0))} Icon={TicketPercent} note="This month: offers, free desserts, free drinks" />
        <StatCard label="Bill offers used" value={ordersThisMonth.filter((order) => order.percent > 0 && !(order.usedReward && !order.hadFreeDessert)).length} Icon={Percent} note="Orders this month" />
        <StatCard
          label="Star rewards used" Icon={Star}
          value={ordersThisMonth.filter((order) => order.usedReward || order.hadFreeDrink).length}
          note={`${ordersThisMonth.filter((order) => order.hadFreeDessert).length} free desserts, ${ordersThisMonth.filter((order) => order.hadFreeDrink).length} free beverages`}
        />
        <StatCard label="Wheel spins" value={ordersThisMonth.filter((order) => order.hasSpin).length} Icon={Disc3} note={treatWheel.isOn ? `Orders of ${rupees(treatWheel.minOrder)} or more` : "The wheel is off"} />
      </StatCardRow>

      <SectionCard
        title="Bill offers"
        subtitle="Money off when the order is big enough. Only the biggest offer that fits is given, and not on an order that uses a star reward. On Saturday and Sunday, offers run from 11am to 4pm only."
        tools={canEdit && <AdminButton Icon={Plus} isSmall onClick={() => setOfferBeingEdited("new")}>Add offer</AdminButton>}
      >
        <DataTable
          caption="Bill offers"
          rows={sortedOffers}
          rowKey={(offer) => String(offer.id)}
          emptyMessage="No bill offers. Add one to give money off big orders."
          columns={[
            { key: "offer", header: "Offer", isMainColumn: true, render: (offer) => <b>{offer.percent}% off</b> },
            { key: "when", header: "When", render: (offer) => `Order of ${rupees(offer.minSpend)} or more` },
            { key: "used", header: "Used this month", render: (offer) => ordersThisMonth.filter((order) => !order.usedReward && order.percent === offer.percent).length },
            {
              key: "on", header: "On / off", render: (offer) => (
                <ToggleSwitch
                  isOn={offer.isOn} label={`${offer.percent}% off offer on`} onText="On" offText="Off"
                  isDisabled={!canEdit || busyKey === `offer-on-${offer.id}`}
                  onChange={(isOn) => void runSave(`offer-on-${offer.id}`, () => setBillOfferOn(offer.id!, isOn), `${offer.percent}% off turned ${isOn ? "on" : "off"}`)}
                />
              ),
            },
            {
              key: "actions", header: "", render: (offer) => canEdit && (
                <RowActionsMenu
                  menuLabel={`${offer.percent}% off offer actions`}
                  actions={[
                    { label: "Edit offer", Icon: Pencil, onSelect: () => setOfferBeingEdited(offer) },
                    { label: "Remove offer", Icon: Trash2, isDanger: true, onSelect: () => void runSave(`offer-remove-${offer.id}`, () => removeBillOffer(offer.id!), `${offer.percent}% off removed`) },
                  ]}
                />
              ),
            },
          ]}
        />
      </SectionCard>

      <div className={styles["offer-card-grid"]}>
        <SectionCard title="Loyalty rewards" subtitle="Brings regulars back every month." tools={canEdit && <AdminButton variant="secondary" Icon={Pencil} isSmall onClick={() => setIsStarRulesOpen(true)}>Edit rules</AdminButton>}>
          <dl className={styles["offer-fact-list"]}>
            <div><dt>Stars for a reward</dt><dd>{starRules.starsNeeded} in one month</dd></div>
            <div><dt>A star from</dt><dd>{rupees(starRules.goldMinOrder)}</dd></div>
            <div><dt>Reward order from</dt><dd>{rupees(starRules.goldMinOrder)}</dd></div>
          </dl>
          <ul className={styles["loyalty-rule-list"]}>
            {loyaltyRules({ stars: starRules.starsNeeded, starFrom: starRules.goldMinOrder, drinkFrom: starRules.drinkMinOrder, tiers: [[starRules.lowMin, starRules.lowPercent], [starRules.highMin, starRules.highPercent]] }).map((line) => <li key={line}>{line}</li>)}
          </ul>
          <p className={styles["offer-rule-note"]}>
            Stars go by the food and drink total, before any discount. The dearest fitting item in the order comes off; without one, the reward waits.
            A free beverage needs every star to come from an order of {rupees(starRules.drinkMinOrder)} or more.
            Stars restart on the 1st of each month; rewards don't run out.
          </p>
        </SectionCard>

        <SectionCard
          title="Treat wheel"
          subtitle="Big orders get one spin. Every spin wins a free treat."
          tools={canEdit && <AdminButton variant="secondary" Icon={Pencil} isSmall onClick={() => setIsWheelOpen(true)}>Edit wheel</AdminButton>}
        >
          <dl className={styles["offer-fact-list"]}>
            <div><dt>One spin for orders from</dt><dd>{rupees(treatWheel.minOrder)} (not with a loyalty reward)</dd></div>
            <div><dt>Wheel is</dt><dd>{treatWheel.isOn ? "On" : "Off"}</dd></div>
          </dl>
          <p className={styles["prize-week-note"]}>The wheel shows {WHEEL_SLICES} of these at a time and swaps them every Monday at midnight. Dark green: on the wheel this week.</p>
          <ul className={styles["prize-chip-list"]} aria-label="Treats on the wheel">
            {treatWheel.prizes.map((prize) => <li key={prize} className={thisWeek.includes(prize) ? styles["prize-chip--this-week"] : undefined}><Gift aria-hidden="true" strokeWidth={1.8} />{prize}{!isInStock(prize) && <small className={styles["prize-out-of-stock-label"]}>Out of stock</small>}</li>)}
          </ul>
        </SectionCard>
      </div>

      {offerBeingEdited && (
        <BillOfferModal
          offer={offerBeingEdited === "new" ? null : offerBeingEdited}
          otherOffers={billOffers.filter((offer) => offerBeingEdited === "new" || offer.id !== offerBeingEdited.id)}
          isSaving={Boolean(busyKey)}
          onSave={(offer) => void saveOffer(offer)}
          onClose={() => setOfferBeingEdited(null)}
        />
      )}
      {isStarRulesOpen && (
        <StarRulesModal
          rules={starRules}
          isSaving={Boolean(busyKey)}
          onSave={async (rules) => { if (await runSave("stars", () => saveStarRules(rules), "Star reward rules saved")) setIsStarRulesOpen(false); }}
          onClose={() => setIsStarRulesOpen(false)}
        />
      )}
      {isWheelOpen && (
        <TreatWheelModal
          wheel={treatWheel}
          menuProducts={menuProducts}
          reload={reload}
          isSaving={Boolean(busyKey)}
          onSave={async (wheel) => { if (await runSave("wheel", () => saveTreatWheel(wheel, offers), "Treat wheel saved")) setIsWheelOpen(false); }}
          onClose={() => setIsWheelOpen(false)}
        />
      )}
      {toast}
    </>
  );
}

function BillOfferModal({ offer, otherOffers, isSaving, onSave, onClose }: { offer: BillOffer | null; otherOffers: BillOffer[]; isSaving: boolean; onSave: (offer: BillOffer) => void; onClose: () => void }) {
  const [minSpendText, setMinSpendText] = useState(offer ? String(offer.minSpend) : "");
  const [percentText, setPercentText] = useState(offer ? String(offer.percent) : "");
  const [errors, setErrors] = useState<Partial<Record<"min" | "percent", string>>>({});

  function save() {
    const minSpend = wholeNumberIn(minSpendText, 100, 100_000);
    const percent = wholeNumberIn(percentText, 1, 50);
    const nextErrors: typeof errors = {};
    if (minSpend === null) nextErrors.min = "Enter an amount from ₹100 to ₹1,00,000.";
    else if (otherOffers.some((other) => other.minSpend === minSpend)) nextErrors.min = "There's already an offer from this amount.";
    if (percent === null) nextErrors.percent = "Enter a number from 1 to 50.";
    setErrors(nextErrors);
    if (nextErrors.min || nextErrors.percent) { document.getElementById(nextErrors.min ? "offer-min-spend" : "offer-percent")?.focus(); return; }
    if (isSaving) return;
    onSave({ id: offer?.id ?? null, minSpend: minSpend!, percent: percent!, isOn: offer?.isOn ?? true });
  }

  return (
    <AdminModal
      title={offer ? "Edit bill offer" : "Add a bill offer"}
      onClose={onClose}
      onSubmit={save}
      footer={<><AdminButton variant="secondary" onClick={onClose}>Cancel</AdminButton><AdminButton type="submit" disabled={isSaving}>{isSaving ? "Saving…" : offer ? "Save offer" : "Add offer"}</AdminButton></>}
    >
      <div className={formTwoColumnClass}>
        <FormField label="Order of at least (₹)" htmlFor="offer-min-spend" error={errors.min} hint="Before any discount.">
          <input id="offer-min-spend" className={formInputClass} inputMode="numeric" value={minSpendText} onChange={(event) => setMinSpendText(event.target.value.replace(/[^\d]/g, ""))} aria-invalid={Boolean(errors.min)} autoComplete="off" />
        </FormField>
        <FormField label="Money off (%)" htmlFor="offer-percent" error={errors.percent}>
          <input id="offer-percent" className={formInputClass} inputMode="numeric" value={percentText} onChange={(event) => setPercentText(event.target.value.replace(/[^\d]/g, ""))} aria-invalid={Boolean(errors.percent)} autoComplete="off" />
        </FormField>
      </div>
    </AdminModal>
  );
}

type StarRuleField = "stars" | "drink" | "gold";

function StarRulesModal({ rules, isSaving, onSave, onClose }: { rules: StarRules; isSaving: boolean; onSave: (rules: StarRules) => void; onClose: () => void }) {
  const [texts, setTexts] = useState<Record<StarRuleField, string>>({
    stars: String(rules.starsNeeded), drink: String(rules.drinkMinOrder), gold: String(rules.goldMinOrder),
  });
  const [errors, setErrors] = useState<Partial<Record<StarRuleField, string>>>({});
  const typeNumber = (field: StarRuleField) => (event: ChangeEvent<HTMLInputElement>) => setTexts({ ...texts, [field]: event.target.value.replace(/[^\d]/g, "") });
  const numberInput = (field: StarRuleField) => (
    <input id={`star-rules-${field}`} className={formInputClass} inputMode="numeric" value={texts[field]} onChange={typeNumber(field)} aria-invalid={Boolean(errors[field])} autoComplete="off" />
  );

  function save() {
    const starsNeeded = wholeNumberIn(texts.stars, 2, 20);
    const drinkMinOrder = wholeNumberIn(texts.drink, 0, 20_000), goldMinOrder = wholeNumberIn(texts.gold, 0, 50_000);
    const nextErrors: typeof errors = {};
    if (starsNeeded === null) nextErrors.stars = "Enter a number from 2 to 20.";
    if (drinkMinOrder === null) nextErrors.drink = "Enter an amount from ₹0 to ₹20,000.";
    if (goldMinOrder === null) nextErrors.gold = "Enter an amount from ₹0 to ₹50,000.";
    setErrors(nextErrors);
    const firstError = (["stars", "gold", "drink"] as const).find((field) => nextErrors[field]);
    if (firstError) { document.getElementById(`star-rules-${firstError}`)?.focus(); return; }
    if (isSaving) return;
    onSave({ ...rules, starsNeeded: starsNeeded!, drinkMinOrder: drinkMinOrder!, goldMinOrder: goldMinOrder! });
  }

  return (
    <AdminModal
      title="Star reward rules"
      subtitle="New rules count from the next order. Stars already earned stay."
      onClose={onClose}
      onSubmit={save}
      footer={<><AdminButton variant="secondary" onClick={onClose}>Cancel</AdminButton><AdminButton type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save rules"}</AdminButton></>}
    >
      <ModalSection number={1} title="Earning stars" note="Orders count by their food and drink total, before any discount.">
        <FormField label="Stars for a reward" htmlFor="star-rules-stars" error={errors.stars} hint="In one calendar month. The next order gets the reward.">
          {numberInput("stars")}
        </FormField>
        <div className={formTwoColumnClass}>
          <FormField label="A star from (₹)" htmlFor="star-rules-gold" error={errors.gold} hint="Each order this big earns a star. The reward: a free brownie, croissant or cookie, on an order this big.">
            {numberInput("gold")}
          </FormField>
          <FormField label="Free beverage from (₹)" htmlFor="star-rules-drink" error={errors.drink} hint="If every order that earned a star was this big, the reward is a free beverage instead.">
            {numberInput("drink")}
          </FormField>
        </div>
      </ModalSection>
    </AdminModal>
  );
}

const MAX_TREAT_NAME = 40; // the database's limit (wheel_prizes.name)

/* "Add a treat": a search box with a list of the products in Menu & pricing that are in stock. Only a product from the list can be added,
   so a treat can't be misspelt. Type to search; ↑ ↓ and Enter, or a tap, pick one. */
function TreatProductPicker({ products, picked, whyNot, hasError, onPick, onEnter }: {
  products: MenuProduct[];
  picked: MenuProduct | null;
  whyNot: (product: MenuProduct) => string; // why this product can't be added, e.g. "On the wheel"; "" = it can
  hasError: boolean;
  onPick: (product: MenuProduct | null) => void;
  onEnter: () => void; // Enter with the list closed: the same as pressing Add
}) {
  const [searchText, setSearchText] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const pickerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const words = searchText.toLowerCase().split(/\s+/).filter(Boolean);
  const found = picked ? products : products.filter((product) => words.every((word) => `${product.name} ${product.categoryName}`.toLowerCase().includes(word)));

  useEffect(() => { if (isOpen) listRef.current?.scrollIntoView({ block: "nearest" }); }, [isOpen]); // the popup scrolls: bring the list into view
  useEffect(() => { if (isOpen && activeIndex >= 0) listRef.current?.children[activeIndex]?.scrollIntoView({ block: "nearest" }); }, [isOpen, activeIndex]);

  // A click elsewhere closes the list, but only once that click is done: closing on blur would move the Add button
  // from under the pointer and the click would be lost.
  useEffect(() => {
    if (!isOpen) return;
    const closeOnOutsideClick = (event: MouseEvent) => { if (!pickerRef.current?.contains(event.target as Node)) setIsOpen(false); };
    document.addEventListener("click", closeOnOutsideClick);
    return () => document.removeEventListener("click", closeOnOutsideClick);
  }, [isOpen]);

  function open() { setIsOpen(true); setActiveIndex(-1); }
  function pick(product: MenuProduct) {
    if (whyNot(product)) return;
    onPick(product);
    setSearchText("");
    setIsOpen(false);
  }
  function move(step: 1 | -1) {
    if (!isOpen) { open(); return; }
    for (let index = activeIndex < 0 && step < 0 ? found.length - 1 : activeIndex + step; index >= 0 && index < found.length; index += step) {
      if (!whyNot(found[index])) { setActiveIndex(index); return; }
    }
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); move(event.key === "ArrowDown" ? 1 : -1); }
    else if (event.key === "Escape" && isOpen) { event.stopPropagation(); setIsOpen(false); } // closes the list, not the popup
    else if (event.key === "Tab") setIsOpen(false);
    else if (event.key === "Enter") {
      event.preventDefault(); // Enter must not save the whole popup
      if (!isOpen) { onEnter(); return; }
      const canPick = found.filter((product) => !whyNot(product));
      const choice = found[activeIndex] ?? (words.length && canPick.length === 1 ? canPick[0] : undefined);
      if (choice) pick(choice);
    }
  }

  return (
    <div ref={pickerRef} className={styles["treat-picker"]}>
      <input
        id="wheel-new-prize" className={`${formInputClass} ${styles["treat-picker-input"]}`} type="text" autoComplete="off" placeholder="Search the menu"
        role="combobox" aria-expanded={isOpen} aria-controls="wheel-product-list" aria-autocomplete="list" aria-invalid={hasError}
        aria-activedescendant={isOpen && found[activeIndex] ? `wheel-product-${found[activeIndex].id}` : undefined}
        value={picked ? picked.name : searchText}
        onChange={(event) => { onPick(null); setSearchText(event.target.value); open(); }}
        onClick={() => { if (!isOpen) open(); }}
        onKeyDown={onKeyDown}
      />
      <ChevronDown className={styles["treat-picker-arrow"]} aria-hidden="true" strokeWidth={2} />
      {isOpen && (
        <ul ref={listRef} id="wheel-product-list" role="listbox" aria-label="Products from Menu & pricing" className={styles["treat-picker-list"]} onMouseDown={(event) => event.preventDefault()}>
          {found.map((product, index) => {
            const reason = whyNot(product);
            return (
              <li
                key={product.id} id={`wheel-product-${product.id}`} role="option" aria-selected={picked?.id === product.id} aria-disabled={Boolean(reason)}
                className={`${styles["treat-picker-option"]} ${index === activeIndex ? styles["treat-picker-option-active"] : ""}`}
                onClick={() => pick(product)}
              >
                <span>{product.name}</span><small>{reason || product.categoryName}</small>
              </li>
            );
          })}
          {found.length === 0 && <li className={styles["treat-picker-empty"]} role="option" aria-selected={false} aria-disabled="true">No product called "{searchText.trim()}" in stock. Check it in Menu & pricing.</li>}
        </ul>
      )}
    </div>
  );
}

function TreatWheelModal({ wheel, menuProducts, reload, isSaving, onSave, onClose }: { wheel: TreatWheel; menuProducts: MenuProduct[]; reload: () => Promise<void>; isSaving: boolean; onSave: (wheel: TreatWheel) => void; onClose: () => void }) {
  const [minOrderText, setMinOrderText] = useState(String(wheel.minOrder));
  const [chosenPrizes, setPrizes] = useState(wheel.prizes);
  const [isOn, setIsOn] = useState(wheel.isOn);
  const [prizeItemIds, setPrizeItemIds] = useState(wheel.prizeItemIds);
  const [pickedProduct, setNewProduct] = useState<MenuProduct | null>(null);
  const [errors, setErrors] = useState<Partial<Record<"min" | "prize", string>>>({});

  // Menu & pricing as it is now: read when the popup opens and every 20 seconds, so new products, deleted ones and stock show by themselves
  useEffect(() => {
    void reload();
    const timer = setInterval(() => void reload(), 20_000);
    return () => clearInterval(timer);
  }, [reload]);
  const productsInStock = menuProducts.filter((product) => product.isInStock);
  const prizes = chosenPrizes.filter((prize) => menuProducts.some((product) => product.id === prizeItemIds[prize])); // a deleted product's treat goes too
  const newProduct = productsInStock.find((product) => product.id === pickedProduct?.id) ?? null; // ran out or deleted after it was picked: the box clears
  useEffect(() => { if (pickedProduct && !newProduct) setNewProduct(null); }, [pickedProduct, newProduct]); // and stays clear when it's back

  // "Cookie" on the wheel is the product "Cookie of the Day": the product behind a treat counts, not only its name
  const isOnWheel = (product: MenuProduct) => prizes.some((prize) => prizeItemIds[prize] === product.id || prize.toLowerCase() === product.name.toLowerCase());
  const whyNot = (product: MenuProduct) => (isOnWheel(product) ? "On the wheel" : product.name.length > MAX_TREAT_NAME ? "Name too long for the wheel" : "");

  function addPrize() {
    const showPrizeError = (message: string) => { setErrors({ ...errors, prize: message }); document.getElementById("wheel-new-prize")?.focus(); };
    if (!newProduct) { showPrizeError("Choose a product from the list."); return; }
    if (isOnWheel(newProduct)) { showPrizeError("That treat is already on the wheel."); return; }
    if (prizes.length >= 24) { showPrizeError("The wheel takes up to 24 treats."); return; }
    setPrizes([...prizes, newProduct.name]);
    setPrizeItemIds({ ...prizeItemIds, [newProduct.name]: newProduct.id });
    setNewProduct(null);
    setErrors({ ...errors, prize: undefined });
  }
  function save() {
    const minOrder = wholeNumberIn(minOrderText, 500, 100_000);
    const nextErrors: typeof errors = {};
    if (minOrder === null) nextErrors.min = "Enter an amount from ₹500 to ₹1,00,000.";
    if (prizes.length < 2) nextErrors.prize = "Keep at least 2 treats on the wheel.";
    else if (newProduct) nextErrors.prize = `Press Add to put ${newProduct.name} on the wheel, or clear the box.`;
    setErrors(nextErrors);
    if (nextErrors.min || nextErrors.prize) { document.getElementById(nextErrors.min ? "wheel-min-order" : "wheel-new-prize")?.focus(); return; }
    if (isSaving) return;
    onSave({ minOrder: minOrder!, prizes, isOn, prizeItemIds });
  }

  return (
    <AdminModal
      title="Treat wheel"
      onClose={onClose}
      onSubmit={save}
      footer={<><AdminButton variant="secondary" onClick={onClose}>Cancel</AdminButton><AdminButton type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save wheel"}</AdminButton></>}
    >
      <ModalSection number={1} title="Who gets a spin">
        <FormField label="Orders from (₹)" htmlFor="wheel-min-order" error={errors.min} hint="Before any discount. One spin per order.">
          <input id="wheel-min-order" className={formInputClass} inputMode="numeric" value={minOrderText} onChange={(event) => setMinOrderText(event.target.value.replace(/[^\d]/g, ""))} aria-invalid={Boolean(errors.min)} autoComplete="off" />
        </FormField>
        <ToggleSwitch isOn={isOn} onChange={setIsOn} label="Treat wheel on" onText="Wheel is on" offText="Wheel is off" />
      </ModalSection>
      <ModalSection number={2} title="Treats on the wheel" note={`The wheel shows ${WHEEL_SLICES} of these each week and swaps them every Monday. Add 12 or more so every week looks different. Every spin wins one of that week's treats, each with the same chance.`}>
        <ul className={styles["prize-chip-list"]}>
          {prizes.map((prize) => (
            <li key={prize}>
              {prize}
              {!isTreatInStock(prize, prizeItemIds, menuProducts) && <small className={styles["prize-out-of-stock-label"]}>Out of stock</small>}
              <button type="button" className={styles["prize-remove-button"]} aria-label={`Remove ${prize}`} onClick={() => setPrizes(prizes.filter((existing) => existing !== prize))}>
                <X aria-hidden="true" strokeWidth={2} />
              </button>
            </li>
          ))}
        </ul>
        <div className={styles["prize-add-row"]}>
          <FormField label="Add a treat" htmlFor="wheel-new-prize" error={errors.prize}>
            <TreatProductPicker products={productsInStock} picked={newProduct} whyNot={whyNot} hasError={Boolean(errors.prize)} onEnter={addPrize}
              onPick={(product) => { setNewProduct(product); if (product) setErrors({ ...errors, prize: undefined }); }} />
          </FormField>
          <AdminButton variant="secondary" Icon={Plus} onClick={addPrize}>Add</AdminButton>
        </div>
      </ModalSection>
    </AdminModal>
  );
}
