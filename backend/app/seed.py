from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.curriculum import Lesson, Subject


SYLLABUS = [
    {
        "slug": "history",
        "name": "History",
        "color_token": "amber",
        "display_order": 1,
        "lessons": [
            (1, "outbreak-of-world-war-i-and-its-aftermath", "Outbreak of World War I and Its Aftermath"),
            (2, "the-world-between-two-world-wars", "The World between Two World Wars"),
            (3, "world-war-ii", "World War II"),
            (4, "the-world-after-world-war-ii", "The World after World War II"),
            (5, "social-and-religious-reform-movements-in-the-19th-century", "Social and Religious Reform Movements in the 19th Century"),
            (6, "early-revolts-against-british-rule-in-tamil-nadu", "Early Revolts against British Rule in Tamil Nadu"),
            (7, "anti-colonial-movements-and-the-birth-of-nationalism", "Anti-Colonial Movements and the Birth of Nationalism"),
            (8, "nationalism-gandhian-phase", "Nationalism: Gandhian Phase"),
            (9, "freedom-struggle-in-tamil-nadu", "Freedom Struggle in Tamil Nadu"),
            (10, "social-transformation-in-tamil-nadu", "Social Transformation in Tamil Nadu"),
        ],
    },
    {
        "slug": "geography",
        "name": "Geography",
        "color_token": "green",
        "display_order": 2,
        "lessons": [
            (1, "india-location-relief-and-drainage", "India: Location, Relief and Drainage"),
            (2, "climate-and-natural-vegetation-of-india", "Climate and Natural Vegetation of India"),
            (3, "india-agriculture", "India: Agriculture"),
            (4, "india-resources-and-industries", "India: Resources and Industries"),
            (5, "india-population-transport-communication-and-trade", "India: Population, Transport, Communication and Trade"),
            (6, "physical-geography-of-tamil-nadu", "Physical Geography of Tamil Nadu"),
            (7, "human-geography-of-tamil-nadu", "Human Geography of Tamil Nadu"),
        ],
    },
    {
        "slug": "civics",
        "name": "Civics",
        "color_token": "blue",
        "display_order": 3,
        "lessons": [
            (1, "indian-constitution", "Indian Constitution"),
            (2, "central-government", "Central Government"),
            (3, "state-government", "State Government"),
            (4, "indias-foreign-policy", "India's Foreign Policy"),
            (5, "indias-international-relations", "India's International Relations"),
        ],
    },
    {
        "slug": "economics",
        "name": "Economics",
        "color_token": "purple",
        "display_order": 4,
        "lessons": [
            (1, "gross-domestic-product-and-its-growth-an-introduction", "Gross Domestic Product and its Growth: an Introduction"),
            (2, "globalization-and-trade", "Globalization and Trade"),
            (3, "food-security-and-nutrition", "Food Security and Nutrition"),
            (4, "government-and-taxes", "Government and Taxes"),
            (5, "industrial-clusters-in-tamil-nadu", "Industrial Clusters in Tamil Nadu"),
        ],
    },
]


def seed_syllabus(db: Session) -> None:
    """Seed the 4 subjects and 27 lesson titles listed in Plan.md Section 9."""
    for subj_data in SYLLABUS:
        subject = db.scalar(select(Subject).where(Subject.slug == subj_data["slug"]))
        if subject is None:
            subject = Subject(
                slug=subj_data["slug"],
                name=subj_data["name"],
                color_token=subj_data["color_token"],
                display_order=subj_data["display_order"],
            )
            db.add(subject)
            db.flush()

        for lesson_number, lesson_slug, title in subj_data["lessons"]:
            full_slug = f"{subj_data['slug']}-{lesson_number:02d}-{lesson_slug}"
            existing = db.scalar(select(Lesson).where(Lesson.slug == full_slug))
            if existing is None:
                db.add(
                    Lesson(
                        subject_id=subject.id,
                        lesson_number=lesson_number,
                        slug=full_slug,
                        title=title,
                        is_published=False,
                        has_map=False,
                    )
                )
    db.commit()
