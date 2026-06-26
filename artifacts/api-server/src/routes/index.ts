import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import usersRouter from "./users";
import postsRouter from "./posts";
import storiesRouter from "./stories";
import notificationsRouter from "./notifications";
import messagesRouter from "./messages";
import exploreRouter from "./explore";
import reelsRouter from "./reels";
import aiRouter from "./ai";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(usersRouter);
router.use(postsRouter);
router.use(storiesRouter);
router.use(notificationsRouter);
router.use(messagesRouter);
router.use(exploreRouter);
router.use(reelsRouter);
router.use(aiRouter);

export default router;
