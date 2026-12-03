from sqlalchemy.orm import Session

from ..models import Assessment, Company, CompanyProfile, Document, Questionnaire
from .document_agent import DocumentIntelligenceAgent
from .questionnaire_agent import QuestionnaireGenerationAgent
from .recommendation_agent import RecommendationActionAgent
from .scoring_agent import ReadinessScoringEngine
from .validation_agent import ValidationAndGapAgent


class CentralAIOrchestrator:
    """
    Coordinates the 5 specialized FRACSNET agents so questionnaire generation,
    document analysis, validation, scoring, and recommendations remain synchronized.
    """

    def __init__(self):
        self.questionnaire_agent = QuestionnaireGenerationAgent()
        self.document_agent = DocumentIntelligenceAgent()
        self.validation_agent = ValidationAndGapAgent()
        self.scoring_engine = ReadinessScoringEngine()
        self.recommendation_agent = RecommendationActionAgent()

    def generate_questionnaire_and_assess(
        self,
        db: Session,
        company: Company,
        profile: CompanyProfile,
        assessment: Assessment,
    ) -> Questionnaire:
        q = self.questionnaire_agent.generate_for_assessment(db, company, profile, assessment)
        self.recalculate_assessment(db, assessment)
        return q

    def analyze_document_and_reassess(
        self,
        db: Session,
        document: Document,
        assessment: Assessment,
    ) -> dict:
        result = self.document_agent.process_document(db, document, assessment)
        score = self.recalculate_assessment(db, assessment)
        result["updated_score"] = score.overall_score
        return result

    def recalculate_assessment(self, db: Session, assessment: Assessment):
        self.validation_agent.run_validation(db, assessment)
        score = self.scoring_engine.calculate_score(db, assessment)
        self.recommendation_agent.generate_roadmap(db, assessment)
        return score


orchestrator = CentralAIOrchestrator()
