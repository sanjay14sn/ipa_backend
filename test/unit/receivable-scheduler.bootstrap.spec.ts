import { ReceivableSchedulerService } from '@receivables/application/services/receivable-scheduler.service';

describe('ReceivableSchedulerService bootstrap catch-up', () => {
  it('runs processDaily once on application bootstrap with the current date', async () => {
    const plans = { processDaily: jest.fn().mockResolvedValue(undefined) };
    const scheduler = new ReceivableSchedulerService(plans as any);

    await scheduler.onApplicationBootstrap();

    expect(plans.processDaily).toHaveBeenCalledTimes(1);
    expect(plans.processDaily.mock.calls[0][0]).toBeInstanceOf(Date);
  });

  it('never blocks startup: a catch-up failure is logged, not thrown', async () => {
    const plans = {
      processDaily: jest.fn().mockRejectedValue(new Error('db down')),
    };
    const scheduler = new ReceivableSchedulerService(plans as any);

    await expect(scheduler.onApplicationBootstrap()).resolves.toBeUndefined();
    expect(plans.processDaily).toHaveBeenCalledTimes(1);
  });

  it('the daily cron still delegates to processDaily', async () => {
    const plans = { processDaily: jest.fn().mockResolvedValue(undefined) };
    const scheduler = new ReceivableSchedulerService(plans as any);

    await scheduler.processDailyReceivables();

    expect(plans.processDaily).toHaveBeenCalledTimes(1);
    expect(plans.processDaily.mock.calls[0][0]).toBeInstanceOf(Date);
  });
});
