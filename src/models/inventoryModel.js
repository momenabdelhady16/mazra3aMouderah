export const categories = [{
  id: "seeds",
  title: "تقاوي",
  titleEn: "Seeds",
  count: 0
}, {
  id: "seedlings",
  title: "شتلات",
  titleEn: "Seedlings",
  count: 0
}, {
  id: "equipment",
  title: "معدات",
  titleEn: "Equipment",
  count: 0
}, {
  id: "irrigation",
  title: "مستلزمات الري",
  titleEn: "Irrigation supplies",
  count: 0
}, {
  id: "pesticides",
  title: "مبيدات",
  titleEn: "Pesticides",
  count: 0
}, {
  id: "fertilizers",
  title: "أسمدة",
  titleEn: "Fertilizers",
  count: 0
}];
function normalizeArabicSearch(value) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("ar");
}
export function filterCategories(categoryList, searchTerm) {
  const normalizedSearch = normalizeArabicSearch(searchTerm);
  return categoryList.filter(category => [category.title, category.titleEn].filter(Boolean).some(value => value.toLocaleLowerCase().includes(normalizedSearch)));
}
export function formatCategoryCount(count) {
  if (count === 0) return "لا توجد فئات";
  if (count === 1) return "فئة واحدة";
  if (count === 2) return "فئتان";
  return count <= 10 ? `${count} فئات` : `${count} فئة`;
}
export function getCategoryCounts(items) {
  return categories.map(category => ({
    ...category,
    count: items.filter(item => item.categoryId === category.id).length
  }));
}
export function filterInventoryItems(items, searchTerm) {
  const normalizedSearch = normalizeArabicSearch(searchTerm);
  return items.filter(item => {
    const category = categories.find(entry => entry.id === item.categoryId);
    return [item.name, item.type, category?.title, category?.titleEn].filter(Boolean).some(value => value.toLocaleLowerCase("ar").includes(normalizedSearch));
  });
}
