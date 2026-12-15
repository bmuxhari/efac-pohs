/* Offers, from Supabase: the ways customers save —
   bill offers (e.g. 5% off from ₹999), star rewards (dessert stars and beverage stars), and the treat wheel for big orders.
   Owners and managers can change them; the customer site follows within 30 seconds. The numbers are this month's real orders. */
import { useState, type ChangeEvent } from "react";
import { Disc3, Gift, Pencil, Percent, Plus, Star, TicketPercent, Trash2, X } from "lucide-react";
import { StatCard, StatCardRow } from "../components/StatCard";
import { SectionCard } from "../components/SectionCard";
import { DataTable } from "../components/DataTable";
import { RowActionsMenu } from "../components/RowActionsMenu";
import { ToggleSwitch } from "../components/ToggleSwitch";
import { AdminButton } from "../components/AdminButton";
import { AdminModal, FormField, ModalSection, formInputClass, formTwoColumnClass } from "../components/AdminModal";
import { useAdminToast } from "../components/useAdminToast";
import { rupees } from "../sample-data/sampleCafeHistory";
import { wheelPrizes, WHEEL_SLICES } from "../../menu-data.js";
import { canChangeMenu, useStaffMember } from "../supabase/useAdminSession";
import { problemMessage } from "../supabase/adminSupabaseRequests";
import {
  removeBillOffer, saveBillOffer, saveStarRules, saveTreatWheel, setBillOfferOn, useOffersData,
  type BillOffer, type OffersData, type StarRules, type TreatWheel,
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
  const { billOffers, starRules, treatWheel, oldPrizes, ordersThisMonth } = offers;
  const thisWeek: string[] = wheelPrizes(Date.now(), treatWheel.prizes);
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
        <StatCard label="Bill offers used" value={ordersThisMonth.filter((order) => order.percent > 0 && !(order.usedReward && !order.hadFreeDessert && !order.hadFreeDrink)).length} Icon={Percent} note="Orders this month" />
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
        <SectionCard title="Star rewards" subtitle="Brings regulars back every month." tools={canEdit && <AdminButton variant="secondary" Icon={Pencil} isSmall onClick={() => setIsStarRulesOpen(true)}>Edit rules</AdminButton>}>
          <dl className={styles["offer-fact-list"]}>
            <div><dt>Stars for a reward</dt><dd>{starRules.starsNeeded} of a kind in one month</dd></div>
            <div><dt>A dessert star from</dt><dd>{rupees(starRules.goldMinOrder)} · reward: a brownie, cookie or croissant free</dd></div>
            <div><dt>A beverage star from</dt><dd>{rupees(starRules.drinkMinOrder)} · reward: any one beverage free</dd></div>
            <div><dt>Or money off and a spin</dt><dd>{starRules.lowPercent}% from {rupees(starRules.lowMin)} · {starRules.highPercent}% from {rupees(starRules.highMin)}</dd></div>
          </dl>
          <p className={styles["offer-rule-note"]}>
            Each order earns one star, by its food and drink total before any discount. After {starRules.starsNeeded} of a kind, the next order of at least
            that amount gets the dearest one in it free (without one, the reward waits). A big enough order gets the money off and a spin of the wheel instead. Stars restart on the 1st of each month; rewards don't run out.
          </p>
        </SectionCard>

        <SectionCard
          title="Treat wheel"
          subtitle="Big orders get one spin. Every spin wins a free treat."
          tools={canEdit && <AdminButton variant="secondary" Icon={Pencil} isSmall onClick={() => setIsWheelOpen(true)}>Edit wheel</AdminButton>}
        >
          <dl className={styles["offer-fact-list"]}>
            <div><dt>One spin for orders from</dt><dd>{rupees(treatWheel.minOrder)}, and reward orders from {rupees(starRules.lowMin)}</dd></div>
            <div><dt>Wheel is</dt><dd>{treatWheel.isOn ? "On" : "Off"}</dd></div>
          </dl>
          <p className={styles["prize-week-note"]}>The wheel shows {WHEEL_SLICES} of these at a time and swaps them every Monday at midnight. Dark green: on the wheel this week.</p>
          <ul className={styles["prize-chip-list"]} aria-label="Treats on the wheel">
            {treatWheel.prizes.map((prize) => <li key={prize} className={thisWeek.includes(prize) ? styles["prize-chip--this-week"] : undefined}><Gift aria-hidden="true" strokeWidth={1.8} />{prize}</li>)}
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
          oldPrizes={oldPrizes}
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
        <FormField label="Stars for a reward" htmlFor="star-rules-stars" error={errors.stars} hint="Of one kind, in one calendar month. The next order gets the reward.">
          {numberInput("stars")}
        </FormField>
        <div className={formTwoColumnClass}>
          <FormField label="Dessert star from (₹)" htmlFor="star-rules-gold" error={errors.gold} hint="Reward: a brownie, cookie or croissant free, on an order this big.">
            {numberInput("gold")}
          </FormField>
          <FormField label="Beverage star from (₹)" htmlFor="star-rules-drink" error={errors.drink} hint="Orders this big earn a beverage star instead. Reward: any beverage free.">
            {numberInput("drink")}
          </FormField>
        </div>
      </ModalSection>
    </AdminModal>
  );
}

function TreatWheelModal({ wheel, oldPrizes, isSaving, onSave, onClose }: { wheel: TreatWheel; oldPrizes: string[]; isSaving: boolean; onSave: (wheel: TreatWheel) => void; onClose: () => void }) {
  const [minOrderText, setMinOrderText] = useState(String(wheel.minOrder));
  const [prizes, setPrizes] = useState(wheel.prizes);
  const [isOn, setIsOn] = useState(wheel.isOn);
  const [newPrize, setNewPrize] = useState("");
  const [errors, setErrors] = useState<Partial<Record<"min" | "prize", string>>>({});

  function addPrize() {
    const typed = newPrize.trim();
    // a treat that was on the wheel before comes back under its old name, so its photo comes back too
    const prize = oldPrizes.find((old) => old.toLowerCase() === typed.toLowerCase()) ?? typed;
    const showPrizeError = (message: string) => { setErrors({ ...errors, prize: message }); document.getElementById("wheel-new-prize")?.focus(); };
    if (!prize) { showPrizeError("Write the treat's name."); return; }
    if (prizes.some((existing) => existing.toLowerCase() === prize.toLowerCase())) { showPrizeError("That treat is already on the wheel."); return; }
    if (prizes.length >= 24) { showPrizeError("The wheel takes up to 24 treats."); return; }
    setPrizes([...prizes, prize]);
    setNewPrize("");
    setErrors({ ...errors, prize: undefined });
  }
  function save() {
    const minOrder = wholeNumberIn(minOrderText, 500, 100_000);
    const nextErrors: typeof errors = {};
    if (minOrder === null) nextErrors.min = "Enter an amount from ₹500 to ₹1,00,000.";
    if (prizes.length < 2) nextErrors.prize = "Keep at least 2 treats on the wheel.";
    setErrors(nextErrors);
    if (nextErrors.min || nextErrors.prize) { document.getElementById(nextErrors.min ? "wheel-min-order" : "wheel-new-prize")?.focus(); return; }
    if (isSaving) return;
    onSave({ minOrder: minOrder!, prizes, isOn });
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
              <button type="button" className={styles["prize-remove-button"]} aria-label={`Remove ${prize}`} onClick={() => setPrizes(prizes.filter((existing) => existing !== prize))}>
                <X aria-hidden="true" strokeWidth={2} />
              </button>
            </li>
          ))}
        </ul>
        <div className={styles["prize-add-row"]}>
          <FormField label="Add a treat" htmlFor="wheel-new-prize" error={errors.prize}>
            <input
              id="wheel-new-prize" className={formInputClass} value={newPrize} maxLength={30} autoComplete="off" aria-invalid={Boolean(errors.prize)}
              onChange={(event) => setNewPrize(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addPrize(); } }}
            />
          </FormField>
          <AdminButton variant="secondary" Icon={Plus} onClick={addPrize}>Add</AdminButton>
        </div>
      </ModalSection>
    </AdminModal>
  );
}
