// 모든 게임 상수. 단위는 미터·초·도.
export const TILE_M = 30;            // 타일 평행변 간격 = 중심 간 거리
export const TANK_LEN_M = 6;
export const SPEED_MAX = 12;         // m/s (2.5초에 1타일, 2배)
export const WORLD_TILES = 150;      // 월드 지름(타일)
export const TEAM_MIN_DIST_TILES = 50;      // 시작 때 적과 최소 거리(1500 m, 조준경 시야 밖)
export const SPAWN_SEP_M = 1500;            // 두 팀 배치 구역 안쪽 줄 사이 거리(m). 월드가 작으면 가장자리 줄
export const SPAWN_HALF_W_M = 450;          // 배치 구역 좌우 반폭(m)

export const SIGHT_NAKED_TILES = 20;
export const SIGHT_SCOPE_TILES = 40;
export const RADAR_RANGE_TILES = 40;
export const RADAR_ARC_DEG = 120;
export const RADAR_PERIOD_S = 2;
export const VIEWSHED_RAYS = 180;
export const MAP_RADIUS_M = 1300;    // HUD 레이더 지도 반경(m): 조준경 시야 40타일 x 30 m + 여유

export const SCOUT_MAX = 2;
export const SCOUT_CHARGE_S = 10;
export const SCOUT_LIFETIME_S = 20;

export const RELOAD_S = 5;
export const MUZZLE_V = 600;         // m/s
export const GRAVITY = 9.8;          // m/s^2
export const DRAG_K = 0.00005;       // 1/m, 공기저항 a = -K*|v|*v (1000 m 비행 1.5~2.0 s 로 조정)
export const HITS_CRIT = 1;
export const HITS_NON = 2;

export const RATIO_NORMAL = 2.0;     // 폰 각도 변화량 배율 (기본)
export const RATIO_PRECISE = 0.5;
export const ZOOM_LEVELS = [2, 3, 4, 6, 8];
export const ZOOM_DEFAULT = 3;
export const PITCH_MIN_DEG = -10;
export const PITCH_MAX_DEG = 20;

export const RESPAWN_S = 5;
export const INVULN_S = 3;
export const KILLCAM_S = 5;
export const FIRE_MARK_S = 1;        // 적이 쏠 때 방향 표시 시간

export const MAX_SLOPE_DEG = 30;

export const ACCEL = 6;              // m/s^2, 궤도 속도가 레버 목표로 가속
export const BACK_MAX = 6;           // m/s, 후진 최대
export const TRACK_W = 5.2;          // m, 선회 계수 (차체 선회 = 속도차 / TRACK_W; 속도 2배 뒤 선회 1/2)
export const CLIMB_SLOPE_DEG = 15;   // 이 경사 초과 오르막부터 감속
export const FOREST_SPEED_K = 0.6;   // 숲 타일 속도 배율