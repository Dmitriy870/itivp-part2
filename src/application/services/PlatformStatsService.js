class PlatformStatsService {
  constructor({ platformStatsRepository, clock }) {
    this.platformStatsRepository = platformStatsRepository;
    this.clock = clock;
  }

  async overview() {
    const now = this.clock.now();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();
    const periods = Array.from({ length: 6 }, (_, index) => {
      const start = new Date(Date.UTC(year, month - 5 + index, 1));
      const end = new Date(Date.UTC(year, month - 4 + index, 1));
      return { month: start.toISOString().slice(0, 7), start, end };
    });
    const overview = await this.platformStatsRepository.overview(periods);
    return { ...overview, asOf: now.toISOString() };
  }
}

module.exports = PlatformStatsService;
