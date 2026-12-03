from typing import List, Literal, Optional
from pydantic import BaseModel, Field, field_validator, model_validator


MachineStatus = Literal["Healthy", "Attention", "Critical"]
RiskLevel = Literal["Low", "Medium", "High", "Critical"]
AlertSeverity = Literal["Warning", "Critical"]


class SensorThresholds(BaseModel):
    tempWarn: float = Field(default=75.0, ge=-50, le=400)
    tempCrit: float = Field(default=88.0, ge=-50, le=400)
    vibWarn: float = Field(default=4.5, ge=0, le=100)
    vibCrit: float = Field(default=7.1, ge=0, le=100)
    pressMin: float = Field(default=2.0, ge=0, le=1000)
    pressMax: float = Field(default=150.0, ge=0, le=1000)
    rpmNominal: int = Field(default=1800, ge=0, le=50000)

    @model_validator(mode="after")
    def validate_ranges(self) -> "SensorThresholds":
        if self.tempCrit < self.tempWarn:
            raise ValueError("tempCrit must be greater than or equal to tempWarn")
        if self.vibCrit < self.vibWarn:
            raise ValueError("vibCrit must be greater than or equal to vibWarn")
        if self.pressMax < self.pressMin:
            raise ValueError("pressMax must be greater than or equal to pressMin")
        return self


class SensorHistoryPoint(BaseModel):
    time: str
    temperature: float
    vibration: float
    pressure: float
    rotationalSpeed: int


class MachineCreate(BaseModel):
    id: str = Field(..., min_length=2, max_length=40, description="Unique machine identifier")
    name: str = Field(..., min_length=2, max_length=120)
    type: str = Field(default="Industrial Asset", min_length=2, max_length=80)
    location: str = Field(default="Plant Floor", min_length=2, max_length=80)
    temperature: float = Field(..., ge=-50, le=400)
    vibration: float = Field(..., ge=0, le=100)
    pressure: float = Field(..., ge=0, le=1000)
    rotationalSpeed: int = Field(..., ge=0, le=50000)
    operatingHours: int = Field(default=0, ge=0)
    thresholds: Optional[SensorThresholds] = None

    @field_validator("id", "name", "type", "location")
    @classmethod
    def strip_non_empty(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank")
        return cleaned


class MachineResponse(BaseModel):
    id: str
    name: str
    type: str
    location: str
    temperature: float
    vibration: float
    pressure: float
    rotationalSpeed: int
    status: MachineStatus
    operatingHours: int
    lastUpdated: str
    thresholds: SensorThresholds
    history: List[SensorHistoryPoint] = Field(default_factory=list)


class PredictionRequest(BaseModel):
    machine_id: Optional[str] = Field(default=None, min_length=2, max_length=40)
    # AI4I 2020 direct sensor inputs
    air_temperature: Optional[float] = Field(default=None, ge=250, le=400, description="Air temperature [K]")
    process_temperature: Optional[float] = Field(default=None, ge=250, le=450, description="Process temperature [K]")
    rotational_speed: Optional[float] = Field(default=None, ge=0, le=50000, description="Rotational speed [rpm]")
    torque: Optional[float] = Field(default=None, ge=0, le=500, description="Torque [Nm]")
    tool_wear: Optional[float] = Field(default=None, ge=0, le=1000, description="Tool wear [min]")
    # Optional fleet telemetry fields for machine-mapped inference
    temperature: Optional[float] = Field(default=None, ge=-50, le=400)
    vibration: Optional[float] = Field(default=None, ge=0, le=100)
    pressure: Optional[float] = Field(default=None, ge=0, le=1000)

    @field_validator("machine_id")
    @classmethod
    def clean_machine_id(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("machine_id cannot be blank")
        return cleaned

    @model_validator(mode="after")
    def require_machine_or_ai4i_features(self) -> "PredictionRequest":
        has_all_ai4i = all(
            v is not None
            for v in (
                self.air_temperature,
                self.process_temperature,
                self.rotational_speed,
                self.torque,
                self.tool_wear,
            )
        )
        if not self.machine_id and not has_all_ai4i:
            raise ValueError(
                "Provide either machine_id or all 5 AI4I sensor features (air_temperature, process_temperature, rotational_speed, torque, tool_wear)."
            )
        return self


class PredictionRecord(BaseModel):
    id: str
    machineId: str
    machineName: str
    machineFailure: Literal["Yes", "No"] = "No"
    failureMode: str
    predictedCategory: str = "No Failure"
    categoryConfidencePct: float = 0.0
    probability: float = Field(..., ge=0, le=100)
    failureProbability: float = Field(default=0.0, ge=0, le=1)
    riskLevel: RiskLevel
    anomalyDetected: bool = False
    anomalyScore: float = 0.0
    horizon: str
    source: str
    modelVersion: str = "ai4i2020-rf-iforest-v1"
    inputFeatures: dict = Field(default_factory=dict)
    rootCauseAnalysis: dict = Field(default_factory=dict)
    maintenanceRecommendations: List[dict] = Field(default_factory=list)
    issues: List[str] = Field(default_factory=list)
    evaluatedAt: str


class AlertRecord(BaseModel):
    id: str
    machineId: str
    machineName: str
    severity: AlertSeverity
    parameter: str
    reading: str
    message: str
    timestamp: str


class FleetStats(BaseModel):
    total: int
    healthy: int
    attention: int
    critical: int


class DashboardResponse(BaseModel):
    fleetStats: FleetStats
    machines: List[MachineResponse]
    alerts: List[AlertRecord]
    dataSource: str


class UploadRowPreview(BaseModel):
    rowNumber: int
    machine_id: str
    name: str
    temperature: float | str
    vibration: float | str
    pressure: float | str
    rotational_speed: int | float | str
    hasError: bool
    issues: List[str] = Field(default_factory=list)


class UploadResponse(BaseModel):
    filename: str
    totalRows: int
    validCount: int
    invalidCount: int
    persistedMachines: int
    alertsGenerated: int
    errors: List[str] = Field(default_factory=list)
    previewRows: List[UploadRowPreview] = Field(default_factory=list)
    message: str


class ReportSummaryResponse(BaseModel):
    generatedAt: str
    fleetStats: FleetStats
    machines: List[MachineResponse]
    recentPredictions: List[PredictionRecord]
    recentAlerts: List[AlertRecord]


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    machine_id: Optional[str] = Field(default=None, max_length=40)
    history: List[ChatTurn] = Field(default_factory=list, max_length=20)
    include_report_context: bool = True


class ChatResponse(BaseModel):
    reply: str
    model: str
    contextSummary: dict = Field(default_factory=dict)
