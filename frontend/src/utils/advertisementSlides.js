const normaliseName = (value) => String(value || '').trim().toLowerCase();

const vacancyBelongsToSchool = (vacancy, school) => {
  if (!vacancy || !school) return false;
  if (vacancy.schoolId && vacancy.schoolId === school.id) return true;
  if (vacancy.school?.id && vacancy.school.id === school.id) return true;

  const department = normaliseName(vacancy.department || vacancy.school?.name);
  const schoolName = normaliseName(school.name);
  const schoolCode = normaliseName(school.code);
  if (!department) return false;
  return (schoolName && (department === schoolName || department.includes(schoolName) || schoolName.includes(department)))
    || (schoolCode && department.includes(schoolCode));
};

/** Build one poster card per image and attach every vacancy represented by that image. */
export function buildAdvertisementSlides(vacancies = [], schools = []) {
  const slidesByUrl = new Map();

  const addSlide = ({ id, url, title, vacancyLinks = [] }) => {
    if (!url) return;
    const key = String(url).trim();
    let slide = slidesByUrl.get(key);
    if (!slide) {
      slide = { id, url: key, title, vacancyLinks: [] };
      slidesByUrl.set(key, slide);
    }
    vacancyLinks.forEach((link) => {
      if (link?.id && !slide.vacancyLinks.some((candidate) => candidate.id === link.id)) slide.vacancyLinks.push(link);
    });
  };

  schools.forEach((school) => {
    const url = school.posterUrl || school.recruitmentPosterUrl;
    if (!url) return;
    const matchingVacancies = vacancies
      .filter((vacancy) => vacancyBelongsToSchool(vacancy, school))
      .map((vacancy) => ({ id: vacancy.id, title: vacancy.position || vacancy.title || 'Vacancy details' }));
    addSlide({ id: `school-${school.id}`, url, title: `Recruitment poster for ${school.name || 'vacancies'}`, vacancyLinks: matchingVacancies });
  });

  vacancies.forEach((vacancy) => {
    if (!vacancy.posterUrl) return;
    addSlide({
      id: `job-${vacancy.id}`,
      url: vacancy.posterUrl,
      title: `Recruitment poster for ${vacancy.position || vacancy.title || 'vacancy'}`,
      vacancyLinks: [{ id: vacancy.id, title: vacancy.position || vacancy.title || 'Vacancy details' }]
    });
  });

  return Array.from(slidesByUrl.values());
}
