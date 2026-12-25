-- 6.1.2 Save on payday: a goal with a monthly amount can ask "put it in?" on the first day of each budget month.
-- payday_done = the last day it was answered (or switched on): a budget month that starts after it still has to ask.
ALTER TABLE goals ADD COLUMN ask_payday BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE goals ADD COLUMN payday_done DATE;
