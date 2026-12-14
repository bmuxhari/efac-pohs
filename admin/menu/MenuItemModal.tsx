/* Add or edit one menu item: 1 Item details, 2 Price, 3 Photo, 4 Availability, 5 Add-ons (only for categories
   that have add-ons). Saved to Supabase by MenuPage. */
import { useState } from "react";
import { ImageOff } from "lucide-react";
import { AdminModal, FormField, ModalSection, formInputClass, formTwoColumnClass } from "../components/AdminModal";
import { AdminButton } from "../components/AdminButton";
import { ToggleSwitch } from "../components/ToggleSwitch";
import { idFromName, sitePhotoPath, type AdminMenuItem, type MenuCategory } from "./useMenuData";
import styles from "./MenuPage.module.css";

type MenuItemModalProps = {
  item: AdminMenuItem | null; // null = a new item
  categories: MenuCategory[];
  addOnsByCategory: Record<string, string[]>; // category id -> add-on names, e.g. "Whipped Cream for Drinks"
  existingIds: string[];
  isSaving: boolean;
  onSave: (item: AdminMenuItem) => void;
  onClose: () => void;
};
type FieldErrors = Partial<Record<"name" | "price", string>>;

export function MenuItemModal({ item, categories, addOnsByCategory, existingIds, isSaving, onSave, onClose }: MenuItemModalProps) {
  const [name, setName] = useState(item?.name ?? "");
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? categories[0]?.id ?? "");
  const [missingPhotoPath, setMissingPhotoPath] = useState(""); // the photo file that wasn't found
  const [note, setNote] = useState(item?.note ?? "");
  const [priceText, setPriceText] = useState(item ? String(item.price) : "");
  const [isAvailable, setIsAvailable] = useState(item?.isAvailable ?? true);
  const [hasAddOns, setHasAddOns] = useState(item?.hasAddOns ?? true);
  const [errors, setErrors] = useState<FieldErrors>({});

  function save() {
    const trimmedName = name.trim();
    const price = Number(priceText);
    const newId = idFromName(trimmedName);
    const nextErrors: FieldErrors = {};
    if (!trimmedName) nextErrors.name = "Enter the item's name.";
    else if (!item && !newId) nextErrors.name = "Use some letters or numbers in the name.";
    else if (!item && existingIds.includes(newId)) nextErrors.name = "An item with this name is already on the menu.";
    if (!priceText.trim()) nextErrors.price = "Enter the price.";
    else if (!Number.isInteger(price) || price < 1 || price > 20000) nextErrors.price = "Enter a whole number of rupees, like 220.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      document.getElementById(nextErrors.name ? "menu-item-name" : "menu-item-price")?.focus();
      return;
    }
    if (isSaving) return;
    onSave({
      id: item?.id ?? newId, name: trimmedName, categoryId, note: note.trim(), price, photo: item?.photo ?? null, isAvailable, hasAddOns,
      popularRank: item?.popularRank ?? null, sortOrder: item?.sortOrder ?? 0,
    });
  }

  // a new item's photo is looked for at menu/<id>.jpg, the same as the customer site does
  const photoPath = sitePhotoPath({ ...(item ?? { photo: null }), id: item?.id ?? idFromName(name) } as AdminMenuItem);
  // the add-ons this category gives, named the way the customer sees them ("Whipped Cream for Drinks" -> "Whipped Cream")
  const addOnNames = (addOnsByCategory[categoryId] ?? []).map((addOnName) => addOnName.replace(/ for .*/, ""));

  return (
    <AdminModal
      title={item ? `Edit ${item.name}` : "Add a menu item"}
      subtitle={item ? "Changes show on the customer site within 30 seconds." : "It goes at the end of the category you choose."}
      onClose={onClose}
      onSubmit={save}
      footer={
        <>
          <AdminButton variant="secondary" onClick={onClose}>Cancel</AdminButton>
          <AdminButton type="submit" disabled={isSaving}>{isSaving ? "Saving…" : item ? "Save changes" : "Add item"}</AdminButton>
        </>
      }
    >
      <ModalSection number={1} title="Item details">
        <FormField label="Name" htmlFor="menu-item-name" error={errors.name}>
          <input id="menu-item-name" className={formInputClass} value={name} onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(errors.name)} autoComplete="off" />
        </FormField>
        <div className={formTwoColumnClass}>
          <FormField label="Category" htmlFor="menu-item-category">
            <select id="menu-item-category" className={formInputClass} value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
            </select>
          </FormField>
          <FormField label="Small note (optional)" htmlFor="menu-item-note" hint="Shown under the name, e.g. Chef special or 20 min.">
            <input id="menu-item-note" className={formInputClass} value={note} onChange={(event) => setNote(event.target.value)} maxLength={40} autoComplete="off" />
          </FormField>
        </div>
      </ModalSection>

      <ModalSection number={2} title="Price">
        <FormField label="Price in rupees" htmlFor="menu-item-price" error={errors.price} hint="Before any offer or star reward.">
          <input id="menu-item-price" className={formInputClass} inputMode="numeric" value={priceText} onChange={(event) => setPriceText(event.target.value.replace(/[^\d]/g, ""))} aria-invalid={Boolean(errors.price)} autoComplete="off" />
        </FormField>
      </ModalSection>

      <ModalSection number={3} title="Photo" note={`Uploading photos here comes later. For now the site uses the file public/images/${photoPath}.`}>
        <div className={styles["menu-modal-photo"]}>
          {photoPath !== "menu/.jpg" && missingPhotoPath !== photoPath
            ? <img key={photoPath} src={`images/${photoPath}`} alt={item ? `Current photo of ${item.name}` : ""} onError={() => setMissingPhotoPath(photoPath)} />
            : <span><ImageOff aria-hidden="true" strokeWidth={1.8} />No photo yet</span>}
        </div>
      </ModalSection>

      <ModalSection number={4} title="Availability" note="Turn this off when the kitchen runs out. Customers then see it as sold out.">
        <ToggleSwitch isOn={isAvailable} onChange={setIsAvailable} label="Available to order" onText="Available" offText="Sold out" />
      </ModalSection>

      {addOnNames.length > 0 && (
        <ModalSection number={5} title="Add-ons" note={`Customers can add ${addOnNames.join(" or ")} to this item. Turn this off if it shouldn't have them.`}>
          <ToggleSwitch isOn={hasAddOns} onChange={setHasAddOns} label="Offer add-ons on this item" onText="Add-ons offered" offText="No add-ons" />
        </ModalSection>
      )}
    </AdminModal>
  );
}
