# Progress

Read this first in a new session. "Continue" means: go on with the first open step.

## Steps

1. **Done: a thin version of the whole thing.** Editor, Run, Stop, Infolog, Error List, files and folders, a small part of the language.
2. **Done: the whole language.** 221 of the 229 cases that need neither D365 nor .NET pass, the other 8 are in the skip list with a reason.
3. **Done: classes**, system classes, SysTestCase. The six rule tests from D365FO-Vendor-Delivery-Management pass (`tests/rules.test.ts`).
4. **Done: tables and data.** All 545 cases in scope pass, 37 more are in the skip list with a reason.
5. **Done: working versions, examples, .zip, README, COMPATIBILITY.md, CI.** The page was looked at in light, dark and at 375 px.
6. **Done: better for beginners.** T-SQL, real folders, help in the editor, more system classes, a new design. See "State after step 6".
7. **Done: the .NET part**, and a calmer red theme. See "State of step 7".
8. **Done: published.** Repo https://github.com/faizalam70806/xforge, page https://faizalam70806.github.io/xforge/. Each push to main runs all tests and then updates the page.

9. **In work: more upgrades**, in this order. Each one is tested and committed before the next.
   - Done: the debugger, exercises that check themselves, share links, F&O files in and out, offline use, a better editor for phones.
   - Done, more of X++: label files, text files, tables that extend a table, views, tables with validity periods, simple forms.
   - Not started, needs a decision: accounts and cloud storage. See "Accounts: what to decide".

10. **In work: XFORGE Studio**, a second page at /xforge-studio/studio/. It has a repository of its own, https://github.com/faizalam70806/xforge-studio, because the user wants it apart from the playground. In the local folder that is the remote `studio`: `git push studio studio:main`. It is public, and each push to its main runs all tests and then updates https://faizalam70806.github.io/xforge-studio/studio/. The remote `origin` is the playground (repo xforge), which does not get Studio. The engine is in both, so a repair of it has to go into both. Stages 1 to 4 of 6 are done, stage 5 is in work, see "Stage 5, where it stands". "Next" means: the next stage. See "XFORGE Studio".

## XFORGE Studio

Students without an F&O environment practise X++ development there as it is done in Visual Studio: design tables, data types and enums, write X++, build, synchronize, start, and later learn the table schema.

### Fixed decisions

- Same repo, same engine, own page. The playground stays as simple as it is and must not load more than before (`npm run size`, also in CI). Each page has a button to the other.
- The object files of F&O are the truth. An object of Studio is the XML that Visual Studio writes (AxTable, AxEdt, AxEnum, AxClass). What Studio does not know stays in the file untouched. The engine gets its table design from this model.
- Studio has solutions of its own in the storage of the browser: the database `xforge-studio`. The database `xpp-playground` stays at version 3, because an older page cannot open a newer one. So a rollback always works. "Open in Studio" copies a project.
- No server, no login, no new dependency without asking.
- Places and names as in Visual Studio, colours and icons of XFORGE, no logos or icons of Microsoft. Nothing dead: a menu entry without a function is left out, and a property without an effect says "Kept in the file, no effect here."
- Not part of it: Microsoft's source code and business logic, reports, workflow, batch, real deployment. They stop with "Not supported yet".
- F&O behaviour only from a source: the 817 snippets, Microsoft Learn, real object files. The rest stands under "Unverified for Studio".
- There is no official description of .axpp. So the export is a .zip with the XML files in the folders of a model. If a real .axpp lies in `samples/`, look at it and support it.
- Push and merge only after a yes, because main goes live by itself. Then everything goes in with one merge commit (`git merge --no-ff`), so that one `git revert -m 1` takes it all back.

### Stages

Before each stage from 2 on, write its "done when" here and show five lines. After each stage: tests, commit, this file, show it, stop. Tests of the changed part while working, pictures only at the end.

1. **Done: objects and screen.** Solutions, tables, data types, enums and classes, the design tree, Properties, code, XML in and out, Start through the engine.
2. **Done: build and synchronize.** Build checks code and design, a click on an error opens the node. Synchronize shows the SQL in Output (CREATE TABLE, later ALTER TABLE) with DATAAREAID, PARTITION, RECID and RECVERSION. Start says when a table is not synchronized. Effects in the engine: length and label of the data type, mandatory fields, unique indexes, relations in validateField and validateWrite, delete actions.
3. **Done: schema explorer.** Source: github.com/microsoft/CDM, folder schemaDocuments/core/operationsCommon/Tables, CC BY 4.0, a fixed commit, only files without a version in the name: 6,023 tables with fields, data types and related tables, from March 2022. The page says so, and that a real version can differ. Name source and licence on the page, in README and in NOTICE. A script makes small files that the page loads on demand, and the service worker keeps only those that were opened. Search by table or field ("which tables have ItemId?"), a page for each table, a map (the table in the middle, at most 12 related ones, the rest on request, a click moves on), the shortest path between two tables (SalesLine to CustGroup). The source names the related table but not the fields of the join: say that, never guess them. For own tables and the practice tables the fields are known: offer the finished X++ select there.
4. **Done: forms and extensions.** Forms with their design tree and the patterns Simple List and Details Master, display menu items, then table and form extensions, Chain of Command and event handlers from the Events node.
5. Queries, views, data entities, then roles, duties and privileges.
6. Ten guided labs, from an empty solution to a small module, checked like the exercises.

### Stage 5 is done when

1. **Queries.** An AxQuery opens as a design tree (Data Sources with Fields, Ranges, Relations, Order By). `new Query(queryStr(X))` and `new QueryRun(queryStr(X))` run with its ranges, joins and order.
2. **Views.** An AxView has data sources and mapped fields, and select reads from it. A computed column says "Not supported yet". XppTools has no such file, so its format needs another source first.
3. **Data entities.** An AxDataEntityView opens as a design tree, and select reads from it. What writing would need is "Not supported yet" where it has no source.
4. **Security.** Roles, duties and privileges with their entry points. Build finds names that do not exist, and the page shows which menu items a role can open, and over which duty and privilege.
5. The real files of these kinds in XppTools (7 queries, 10 data entities, 48 privileges, 3 duties, 6 roles) stay the same, byte for byte. All earlier tests pass, conformance stays at 743 right and 0 wrong, and the playground does not load more.

### Stage 5, where it stands

- **Done and tested**: queries. `query-shapes.ts` has the nodes, `query-code.ts` turns a query into an X++ class that builds it (`PlaygroundQueryOf…`), and the checker of the engine leads `new Query(queryStr(X))` and `new QueryRun(queryStr(X))` there. A joined data source follows a relation of the tables (JoinRelationName).
- "Not supported yet" in a query: Order By, Group By and Having (XppTools has no example of their format), a choice of fields, methods, and a name of a query that is only known at run time.
- **Done and tested**: security. `security.ts` has the nodes of roles, duties and privileges, the checks of their names in Build, and `accessOf`: the node Opens shows which menu items a role opens, with which rights and over which duty and privilege. Only display menu items are checked. Starting a form as a role is not there: every form opens for everybody.
- **Next**: data entities. No code for them is written yet. What the 10 real files show: Fields are AxDataEntityViewField with i:type AxDataEntityViewMappedField (Name, DataField, DataSource, some with AllowEdit, AllowEditOnCreate, AccessModifier), Keys have AxDataEntityViewKey with AxDataEntityViewKeyField (DataField), and ViewMetadata (a single element, so it belongs into SINGLE of `object-file.ts`) holds Name, SourceCode and the DataSources of a query, so the shapes of `query-shapes.ts` fit. The engine has views already (`ViewDesign` in `src/engine/tables.ts`: sources with `on`, ranges, fields with `from`), so `engine-files.ts` can write a table file with a view. `on` must be made from the relation of the join.
- Views last: XppTools has no AxView, so their format needs a source.
- Not looked at in a browser yet: queries, security and form extensions.

### Stage 4 is done when

1. A form opens as a design tree (Data Sources, Design with its controls, Methods, Events). A new one starts with the pattern Simple List or Details Master. The real forms, form extensions, table extensions and display menu items of XppTools stay the same, byte for byte.
2. Start runs a form, and so does a display menu item: the grid, FastTabs, buttons, and the methods of the form, its data source and its buttons. What cannot run says "Not supported yet".
3. Extensions of tables and forms add fields and controls. Synchronize writes the ALTER TABLE for the fields of an extension.
4. Chain of Command works for classes, tables, forms, data sources and controls, with next. What is wrong has a message.
5. A handler for an event comes from the Events node into a class and runs. All earlier tests pass, conformance stays at 743 right and 0 wrong, and the playground does not load more.

### Stage 4, checked

- **Done, tested and looked at**: forms with their design tree, Simple List and Details Master from a right click on a table, display menu items, Start for both, FastTabs in the window, table extensions with "Create extension" and their ALTER TABLE.
- **Done and tested**: Chain of Command with formStr, formDataSourceStr and formControlStr, event handlers for forms, data sources and buttons, the nodes Events with "Copy event handler method", and formDataSourceStr and formControlStr as functions.
- **Done and tested**: form extensions with "Create extension" at a form. Each new control says where it goes (Parent, Previous Sibling, Position Type).
- Says "Not supported yet": a second data source, methods and handlers of a single field (formDataFieldStr), controls that show a display method, extensions of the tables that come with XFORGE.

### Stage 3 is done when

1. **The data is that of the source.** `npm run schema` makes small files from commit c61b84d of microsoft/CDM (March 2022): 6,023 tables, 66,304 fields, 22,460 relations, and a test compares all of them with the source. The page, README and NOTICE name source and licence, and the page says that a real version can differ.
2. **Search finds tables and fields.** "Which tables have ItemId?" gives 389 tables (363 write it ItemId, 19 itemId and 7 ItemID, which is the same name in X++), a name or a label finds its table, all of it with mouse and keyboard.
3. **Each table has a page** with fields, data types and related tables in both directions. It says that the source does not name the fields of a join. For the tables of the open solution and the practice tables there is the finished X++ select, and a test compiles and runs each one.
4. **Map and path work.** The table in the middle, at most 12 around it, the rest on request, a click moves on. The path is the shortest one, such as SalesLine to CustGroup, checked against a second way to count.
5. **It stays light and works offline.** Files load when somebody needs them, the service worker keeps only those that were opened, the playground does not get bigger. All old tests pass, conformance stays at 743 right and 0 wrong, looked at with mouse and keyboard, light and dark, also on a small screen.

### Stage 3, checked

- `tests/studio-schema.test.ts`: every table, field and relation of the small files is compared with the source, the paths of 67 pairs with a second way to count, and every finished select of the practice tables and of own tables compiles, runs and finds rows. `tests/offline.test.ts`: the service worker keeps the opened files and takes them along to a new version.
- 454 tests pass, conformance 743 right and 0 wrong. The playground loads 6,496,083 bytes on a computer, 19,058 less than before Studio.
- In the page, with mouse and keyboard: "which tables have ItemId?" gives 389 tables, SalesLine has its page, map and paths, SalesLine to CustGroup is one step, SalesLine to VendGroup two. "Add as a class" on the path from SalesLine to PaymTerm and Start show 16 rows. All four themes, 1366x768, 1920x1080 and 390 px (there the map is a list), and with the server switched off.
- The explorer loads about 0.5 MB before packing when it opens, for the first search 0.6 MB more, and for a page of a table one file of about 16 KB.
- A test of stage 1 failed once in a while, because it compared two .zip files with the time in them. It gives both the same time now.
- Not tried: a real phone, Safari and Firefox, and the service worker with these files in a real browser (it has tests).

### Stage 2 is done when

1. **Synchronize works from an empty database on.** The button, the menu Dynamics 365 and the menu of the project write the SQL to Output: CREATE TABLE with DATAAREAID, PARTITION, RECID and RECVERSION and the indexes, after a change of the design ALTER TABLE, after deleting a table DROP TABLE. A second run changes nothing. Rows that a unique index does not allow are an error that names them.
2. **Start says which table is not synchronized** and why, and offers "Synchronize and start". Without a difference it starts as before.
3. **Relations count.** validateField and validateWrite are false for a value that the related table does not have (Validate = Yes), also with fixed values and with RecId, and insert() alone does not check, as Microsoft's page says.
4. **Delete actions count.** Restricted makes validateDelete false, Cascade deletes the related rows down to the last table, through their own delete methods, also with delete_from. The property On Delete of a relation and the node Delete Actions both work.
5. **Build finds design errors** in relations and delete actions (table, field or type wrong or missing), and a click opens the node. All old tests pass, conformance stays at 743 right and 0 wrong, the playground does not get bigger, real XppTools files stay byte for byte, and it is looked at with mouse and keyboard, light and dark.

### Stage 2, checked

- In the page: Start with a new table asks for Synchronize, writes CREATE TABLE and runs. A second table with a field, a relation and On Delete = Cascade: the relation without a table is an error at once, a click on it in the Error List opens the relation and its property Related Table. validateWrite is false for a loan that is not there, and deleting the loan takes the line along. Taking a field away asks first, because one row has a value there, and writes DROP COLUMN; Undo and Start write ADD. Deleting the solution takes its rows and its database away. White and dark, 1366x768, 1920x1080 and 390 px.
- `tests/studio-relations.test.ts` (relations, delete actions, errors of the design) and `tests/studio-synchronize.test.ts` (the SQL, changes, refused rows, tables of XppTools). The T-SQL of XFORGE runs the SQL of both without an error; that is not SQL Server.
- 438 tests pass, conformance 743 right and 0 wrong, the 339 files of XppTools are the same byte for byte. The playground loads 6,495,894 bytes on a computer, 19,247 less than before Studio.
- Two equal rows and then a unique index: Synchronize names the value that is there twice, the table stays as it was, and the program does not start.
- Not seen in the page, only in the tests: the error for a field that gets too short for its rows, Restricted, and the node Delete Actions.

### Stage 1, checked

- With the mouse, and again with the keyboard only, from an empty solution: the data type CustLoanId, the enum CustLoanStatus, the table CustLoanTable with four fields, a unique index and a relation, find and exist, and a class. Start shows the rows, and after a reload everything is still there.
- Export, delete, import: the four XML files are the same byte for byte (in the page and in `tests/studio-solution.test.ts`). The .zip itself only differs in the times of its entries.
- Round trip with the 339 tables, data types, enums and classes of github.com/TrudAX/XppTools (MIT, commit 8f525fc, fetched by the test): read and written byte for byte without an exception, also after setting every property and the code to what they were. After adding and taking away nodes and methods again, three classes differ: a comment behind the last line of a method goes to the method below (`COMMENT_MOVES` in `tests/studio-roundtrip.test.ts`). The same test lists why an object that is made again from nothing can differ, and how often.
- 1366x768 and 1920x1080, light and dark, red and navy at a glance, and 820 and 390 px, where the panels are tabs.
- Not tried: a real phone, Safari and Firefox, and Studio without internet in a real browser (the lists of the service worker have tests).

### Where things are

- `studio/index.html`, `src/studio/main.ts`, `app.ts` (puts the window together), `studio.css`, `ui/` (tree, designer, Properties, explorers, menus, dialogs, Output).
- `xml-tree.ts` reads XML and keeps every blank of it. `object-file.ts` is one object: properties, nodes, code. `shapes.ts` says which nodes and properties an object has, in the order of real files. `design.ts` has the sentences for the properties, `sheets.ts` what Properties shows.
- `solution.ts` holds the objects of the open solution with Undo, `db.ts` stores them, `archive.ts` does the .zip and the copy from the playground.
- `synchronize.ts` compares the design with the database and writes the SQL, without a page and without storage. `database.ts` keeps what the database looks like since the last time (in the store `data` of `xforge-studio`, under the id of the solution and `:schema`) and changes the rows.
- In the engine: `relations.ts` checks relations and delete actions of a design and turns them into code, `data/related.ts` looks for related rows and says what a delete takes along. Both are for table files with `relations` or `deletes`; those of the playground have none and stay as they were.
- Schema explorer: `schema.ts` loads the small files of `public/schema/c61b84d/`, `table-world.ts` puts them together with the practice tables and those of the solution (search, neighbours, paths), `joins.ts` knows the fields of the joins of these and writes the select. In `ui/`: `schema-explorer.ts` (the tab with its pages), `schema-map.ts`, `schema-parts.ts`.
- `tests/cdm.ts` fetches the source into `node_modules/.cache`, `tests/schema-files.ts` makes the small files from it (`npm run schema`). When their format changes, the folder needs another name, because the service worker never loads an opened file again.
- `engine-files.ts` turns the objects into files for the engine and leads its errors back to the nodes. Data types go to the engine as files of the kind `edt` (`useOwnTypes` in `engine/types.ts`).

- Forms: `form-shapes.ts` has the nodes and the order of their properties, `form-code.ts` joins the code of a form into one class and takes it apart again, `form-patterns.ts` writes new forms, `form-design.ts` turns the design into what the engine runs. `extensions.ts` puts the parts of extensions into their table or form, for Build and Synchronize, and leads problems back.
- In the engine: `hierarchy.ts` links extensions of forms and their parts (a part without code gets an empty class in `formDecls`), and `system/handlers.ts` turns event handlers into Chain of Command (`FORM_EVENTS` has the names).

### Small decisions

- Start takes the startup object of the project, else the open class with a main method, else the only class with one, or with tests. Otherwise it asks for a startup object.
- Build is a check of code and design, there is no file that it makes. "No change" means that nothing in the solution is different from the last build of the project. Clean forgets that.
- A new name in the Solution Explorer or in the design changes the object itself, and its class line. What uses the old name is in the Error List then. F2 in the code changes all uses in the code.
- The rows of a solution are not part of an export. Text files that a program writes are not kept in Studio, and Output says so.
- The practice tables, system enums and data types are in the Application Explorer, and nobody can change them.
- A phone opens an object with one touch. Under 360 px the playground has no room for the button "Studio"; its search has the command.
- An index in a file of F&O without AllowDuplicates is unique, as real files show. The import and the export of the playground had this the wrong way round until now.

- The database only has the tables of the last Synchronize, not a second copy of the rows. A program works with the design. So Start compares first and asks, where F&O would start and could stop with an SQL error.
- A table with errors in its design waits: Synchronize says so and does the others. Synchronize for one project leaves the tables of other projects alone, but drops those that are not in the solution any more.
- A new name for a table or a field is a new table or column, and the values of the old one go away. Synchronize asks first when there are values, and Undo does not bring them back.
- Tables that extend each other: "Not supported yet" for their SQL, because no source shows how the database keeps them. Their rows work.
- "Delete all rows" in the menu of a table helps when rows stand in the way of a unique index.

- Schema explorer: names that differ only in upper and lower case are one field, as in X++. It has the spelling that most tables use.
- Lists and map start with the tables whose joins are known, then those that many others point to. Tables of the same family, such as SalesLine and SalesTable, count four times. CompanyInfo comes last, because 4,205 tables point to it.
- A path may follow a relation in both directions. Of the shortest ones, those with a finished select come first, then those that only go in one direction, at most 20. A path over CompanyInfo is only shown when there is no other one, with a sentence that it says little.
- A path needs the whole name of a table. HcmWorker is not in the source, and the page must not turn it into HcmWorkerGroup_RU by itself: it offers similar names.
- That a table extends another one is on its page, but it is no line of the map and no step of a path.
- While the schema explorer is open, the panel with Output is hidden on wide screens, because the map needs the height.

- Forms: a Details Master shows the grid and the FastTabs of the current row in one window. The panel at the side, the title and the quick filter are in the file, but they do nothing here. The form has its own New, Save, Undo and Delete, so a command button is only kept.
- An entry of the menu makes a form and a display menu item with the same name, as F&O projects often have it. A menu item has names of its own kind, all other objects share one.
- The code of a form with a problem in its design does not start. The message stands at the node.
- In an extension of a data source or a button, only `element` leads to the variables of the form.

### Sources of stage 4

- Form patterns: https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/user-interface/simple-list-form-pattern and https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/user-interface/details-master-form-pattern
- Chain of Command: https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/extensibility/method-wrapping-coc
- Extensions and event handlers: https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/extensibility/customize-model-elements-extensions
- The files: 51 forms, 51 display menu items, 6 table extensions and 8 form extensions of XppTools (the commit of stage 1). A test reads and writes all of them.

### Sources of stage 3

- The tables: https://github.com/microsoft/CDM/tree/c61b84d402a0dad68156ed9536f9f4084fa2607a/schemaDocuments/core/operationsCommon/Tables, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). NOTICE says what was changed.

### Sources of stage 2

- Properties of tables, relations and indexes: https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/dev-ref/application-explorer-aot-properties
- Delete actions: https://learn.microsoft.com/en-us/previous-versions/dynamicsax-2012/developer/how-to-create-delete-actions, delete, doDelete and delete_from: https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/dev-ref/xpp-data/xpp-delete, skipDeleteActions: https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/dev-ref/xpp-data/xpp-data-perf
- validateField, validateWrite and validateDelete: https://technet.microsoft.com/EN-US/aa625830(v=ax.60)
- Synchronize: https://learn.microsoft.com/en-us/training/modules/customize-visual-studio-finance-operations/5-synchronize
- System fields and indexes: https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/dev-ref/system-tables and https://learn.microsoft.com/en-us/previous-versions/dynamicsax-2012/developer/indexes-overview
- What the SQL of real databases looks like: public scripts in zhixinTeam/QLSDelivery (AX 2012) and the tests of TrudAX/D365FO-DB-Sync. Nothing is copied from them.

### Unverified for Studio

- Forms: the version and the style of the pattern Details Master in the file (left out), because XppTools has no such form. That a form opened from a record does not filter its rows by itself: here it shows all rows, F&O can do more with a dynalink.
- Form extensions: that a control without Position Type comes last in its parent, and what Previous Sibling does without a Position Type (here: the same as AfterItem).
- Event handlers of forms: around which method each event comes, and that a cancelled ValidatingWrite still runs validateWrite itself. The names are from the reference, the times follow the names.

- Relations: the words of the messages, that an empty field asks for nothing (also in a relation with several fields), and that validateWrite of a table looks at relations.
- Delete actions: that delete() alone does not look at Restricted, and that related rows go before the row itself. "Not supported yet" stops these: deleting a row directly that is held with Cascade+Restricted, a cascade that comes to a row held with Restricted, and an On Delete that says something else than the delete action for the same relation.
- Synchronize: the exact text of the statements, the order of the columns, the types for texts without an end, containers and guids, columns for the time zone of a UtcDateTime (left out), and which index is clustered. Real names of indexes also have the number of the table (I_077ACCOUNTIDX), here they do not.
- Synchronize: what F&O does with a shorter field, another type, a new name and a table that is gone.

- Schema explorer: that a field which cannot be empty in the source is a mandatory field of F&O. The page says only "cannot be empty". The names of the relations are those of the source, and nobody compared them with a real environment.

- The place of properties that no real file has, in the order of the file: Abstract, Extends, InstanceRelationType, SupportInheritance, ValidTimeState and some more. They follow the alphabet, as the others do.
- What a new object starts with: a new index allows duplicates, a new enum has Use Enum Value No, and the names of new items and the text of a new method.
- The type names of the data types for whole numbers, reals, dates, times and guids that XppTools does not have follow the others.
- The menu names of the kinds of relations, and the wording of the lines of Build.
- That an enum field without an enum is an error, and with which words.

## State of step 9

- Debugger, engine (`src/engine/debug.ts`): a program that starts with `debug` gets a `HALT` in front of each statement, all others stay as they are and lose no time. `state.debug` holds the breakpoints and how to go on. `Inspector` turns the values into text and gives what is inside of them on request. `linesToStop` tells which lines have a statement.
- Debugger, page: `src/debugger.ts` (breakpoints, bar with the steps, values under the pointer), `ui/debug-view.ts` (Variables). The breakpoints are part of the look of the page (`view-state.ts`), not of the project. Run uses them when there are some.
- Not in the debugger: conditions on breakpoints, changing a value, own expressions to watch, SQL scripts.

- Exercises: `src/exercises.ts` has the tasks, `src/engine/judge.ts` checks an answer (output, calls with expected values, small programs that look closer, words that the code must have; 3 seconds at most), `ui/task-view.ts` is the sheet beside the code. In the tree they are items with `task`: the text can change and is stored, the name and the place cannot. Each one runs alone, on fresh practice rows.
- `tests/exercises.test.ts` solves each exercise and checks that nobody passes with the first code. To add one, add it to the list; its `id` must never change, because the answers are stored with it.

- Share links: `src/store/share.ts` packs the files (`#program=1.` and base64url of a checksum and the deflated JSON) and checks what comes in, because anybody can write a link. `ui/links.ts` copies and opens them. A link to a file takes along what `neededFiles` finds. Rows and folders are not in it. Longer than 60,000 characters is refused, from 8,000 on the page warns.

- F&O files: `src/store/fo-files.ts` reads and writes the XML of classes, enums and tables, `store/xml.ts` is a small XML reader without DTD. Ways in: a folder, a .zip, single files, dropping them. `readModel` lists what stays out. Extended data types of a model become the plain type of the field. Label files in en-US come along, other languages do not.
- Export cuts a class only at its braces, so code goes along that the playground cannot run. Statements without a class become a class with `main`.
- `tests/rules.test.ts` and `tests/fo-files.test.ts` use the files of a real project: 14 objects go in and out without a change.
- Offline: `src/offline/service-worker.js` keeps the files of a version, `offline/build.ts` puts the list and `index.html` into it (`dist/sw.js`), `offline/page.ts` registers it, only in a build. A new version waits: a message offers it, or the next visit with a single tab brings it in. The files of the version before stay for other tabs. Phones do not load the big editor.
- Looked at in a real browser with the server's files taken away: opening, running a program, changing to a new version. The browser says that the page can be installed. Not tried: a real installation, Safari and Firefox.
- Phones: `ui/touch-editor.ts` is a transparent text field over the coloured text, so every phone keyboard works as usual. `ui/grammar.ts` has the colour rules for it and for Monaco, `ui/typing.ts` indents, snippets and undo. With the keyboard open, the page shows only the code (`typing` on the html element).
- Phones, why no other editor: CodeMirror works on phones too, but it would be about 13 more packages. The own one has 500 lines.
- Phones, looked at in Brave as an emulated phone (375 px, touch, open words as phone keyboards send them). Not tried: a real phone. For Safari on iPhones there is a correction of 3 points in the style that nobody has checked.
- The icons in `public` are the logo as PNG, made once with ImageMagick. In `icon-maskable.png` it is smaller, because phones cut the edges off.
- Unverified: no F&O environment has read an exported file. `.axpp` packages are not supported.

- Label files: `src/engine/labels.ts` reads `Key=Text` lines, the checker puts the text in the place of `"@File:Key"`. The eight label cases of the real compiler pass with a label file of the project (`tests/labels.test.ts`). Only English (`.en-us.label.txt`), and a renamed label file or key does not change the code.
- Text files: a program reads and writes the files of its project that end in .txt, .csv, .tsv, .json or .log (`src/engine/data/disk.ts`), with TextIo and AsciiIo (`library/files.ts`) and with .NET (`clr/library/files.ts`). `StoredData.files` carries them in, and out only what changed. A path is a name, or a name in `C:\` or `C:\Temp`.
- Microsoft's pages about TextIo leave gaps. The program stops where the standard delimiter between fields would count, and for reals, dates and enums. Unverified: the status at the end of a file (here FileTooShort), an empty line (one empty field), null for a missing file (the examples of Microsoft test for it).
- Table inheritance: the design of a table has `extends`, `abstract` and `relation` (the field that F&O calls InstanceRelationType). `inherit` in `hierarchy.ts` puts the base table into the class chain, so fields, methods and casts work as for classes. All rows of an inheritance are together under the name of the first table (`TableCode.root`), and `kinds` tells which of them a table sees. Each table is stored for itself.
- A select into a variable of the base table changes the class of the record to that of its row (`Buffer.declared` keeps the one of the variable). Rules and tests come from Microsoft's pages about AX 2012 and from eight snippets of the real compiler. The practice table DirPartyTable can be a base table, so a DirPerson of one's own works.
- Views: a view is a table file whose design has `sources` and `ranges` instead of indexes (`src/engine/views.ts`, `ui/view-form.ts`). `linkViews` finds the fields behind it and their types, `viewRows` in `data/query.ts` reads the rows new for each search. Rules from Microsoft's page "View Basics": inner joins only, totals for each field, read-only. Without a company in the first table, the view has none.
- Tables with validity periods: `periods` in the settings line of the design (type, index with the key, gaps), checked in `src/engine/periods.ts`. `data/periods.ts` finds the valid rows for a search and keeps the periods apart in an update. The rules come from Microsoft's pages "Effects of Valid Time State Tables on Read and Write Operations" and "Date effectivity". What they leave open stops the program: an insert that overlaps, a change that covers a whole other period, a new period for a row that is not valid now or that starts today.
- Unverified for validity periods: after an update with CreateNewTimePeriod the variable holds the new row, the new row has the new RecId, and the old one ends a day (or a second) before now. SQL scripts see and change all rows without these rules, as a database does.
- Unverified for views: with totals, the fields without one make the groups, no rows give no group, and RecId is 1010 for each row. Not there: views from a query object, computed columns, outer joins, T-SQL on a view of X++, and views in F&O files.
- Simple forms: a form file is a class that extends FormRun, with a design behind it as in a table file (`src/engine/forms.ts`: caption, table, what somebody may do, fields, buttons). The checker gives the form the hidden variables `Table`, `Table_ds` and one for each button, and turns the classes inside of it into classes such as `Form.CustTable`. FormRun, FormDataSource, FormButtonControl, FormDataObject and FormDesign are X++ (`system/forms.ts`). `library/forms.ts` makes the parts and the `FormView` that the page shows.
- The form and the page take turns: `formEvent` stops the program with a question of the kind `form`, and the answer is one thing that somebody did (`row`, `edit`, `new`, `save`, `undo`, `delete`, `click`, `close`). `ui/form-window.ts` shows it over the editor and keeps what somebody does while the program is busy. An error in a method goes to the Infolog, and the form stays open.
- The record of a form is one object, shared by the form and its data source. So these stop with "Not supported yet": another value for it, a select into it, and `update` or `delete` of it in the code. `Table_ds.write()` and `delete()` do that.
- Not in forms: more than one data source, other controls, lookups, a check of foreign keys, choosing several rows, temporary tables, menu items, form extensions and event handlers, forms in F&O files.
- Unverified for forms, because only two pages about AX 2012 describe the order: `init` and `run` of the form run around those of the data source. A changed row is saved in front of another row, a click on a button and closing. `active` also runs when there is no row. What the code changes shows without `refresh`. `validateDelete` asks the question. A form reads 1,000 rows at most.
- Not with inheritance: temporary tables, T-SQL, handlers for events of tables, `insert` of a record that was read through the base table. Unverified: a derived table takes over company, created and modified from the first table.

- Before a push: the version that is live was opened, a program changed and run, then this version at the same address. The code, the kept version and the rows were still there. All tests pass in a fresh clone too.

## Accounts: what to decide

Nothing of this is built. The page still has no login and no server, and says so. Looked up in December 2026:

- **Stay without accounts.** Costs nothing, and nobody else's data is in our hands. To take work to another computer there are the .zip file, a real folder (Chrome and Edge) and the share link.
- **Firebase, plan Spark.** 1 GiB and each day 50,000 reads and 20,000 writes without cost; over that it stops instead of sending a bill (https://firebase.google.com/docs/projects/billing/firebase-pricing-plans, https://firebase.google.com/pricing).
- **Supabase, plan Free.** 50,000 users a month and 500 MB, but a project pauses after a week with little use (https://supabase.com/pricing). For a small page that can happen often.
- **Files in the GitHub account of the student.** The storage would be theirs, but the way back from the login needs a secret that a page without a server cannot keep (https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps). Not settled whether it works without one.

Proposal: stay without accounts until students ask for it. If it is wanted, take Firebase, as something that nobody has to use. It then needs a project that the owner creates, a privacy page (which data, where, how long), a button that deletes the account with all files, rules that let everybody read only their own files, and a way to deal with two computers that changed the same file.

## State of step 7

- Works: the types in `src/engine/clr/library/`, `using`, `byref`, `catch (e)`, CLRInterop, AifUtil. `clr/check.ts` checks, `clr/run.ts` runs.
- Conformance: 732 pass, 85 skipped, 0 open, 0 wrong. Correction: earlier notes say that 235 snippets need .NET. It was 200. The other 35 compare the SQL text for the database server and are in the skip list now.
- `tests/dotnet/` holds 588 pieces of code with the results of .NET 8. `node tests/dotnet/cases.ts --write` makes them again and needs the .NET SDK.
- Help in the editor: `clr/help.ts` gives the suggestions, explanations and parameters of .NET. Members that the playground does not have are explained, but not suggested.
- Examples 25 and 26 use .NET.
- Looked at by hand in all three themes and at 375 px: running, Stop, versions after a reload, the Error List, a program that asks for input.
- Unverified: the messages of .NET exceptions follow the .NET Framework from its documentation, not from a run.

## Commands

- `npm run dev`: the page at http://localhost:5173/xforge-studio/, Studio at http://localhost:5173/xforge-studio/studio/
- `npm test`: all tests, in Node without a build
- `npm run conformance`: counts and wrong results against the real compiler; add `-- open` for the gaps
- `npm run compatibility`: runs all tests and writes COMPATIBILITY.md; add `-- check` to only compare, as CI does
- `node tests/examples.test.ts --write`: writes the expected output of the examples again, after a wanted change
- `npm run build`: type check and both pages in `dist`
- `npm run size`: after a build, compares what the playground loads with the time before Studio

## State after step 2

- Conformance: 817 cases, 324 pass, 9 skipped, 484 open, 0 wrong. Without D365 and .NET: 221 of 229 pass, 8 skipped. The skip list with the reasons is in `tests/conformance/cases.ts`: six cases need label files of Microsoft, one is .NET without saying so, one crashes the real compiler. The ninth, with a D365 type, only differs in upper and lower case.
- `tests/conformance.test.ts` fails when a case gives a wrong result, when one of the 229 is open without a reason, or when fewer pass than before.
- One million loop steps with an addition and a mod: about 50 ms in Node on this laptop, with reals or a method call 60 to 70 ms, with anytype 170 ms.
- The language: all primitive types, containers, arrays, enums, date, utcdatetime, guid, anytype, four extended data types, all operators except as and is, all statements except those for tables, macros, const, local functions, try, catch, finally, throw and retry, transactions, changecompany.
- Classes, as far as the cases needed them: objects, new, this, variables and methods with and without static, const, default values, prmIsDefault.
- 166 functions and methods of the system in `src/engine/library`. The examples of the reference are in `tests/library.test.ts`.
- Enum files with a table for name, label and value.

## State after step 3

- Conformance: 352 pass, 12 skipped, 453 open, 0 wrong. Everything that needs neither D365 nor .NET passes or has a reason.
- `hierarchy.ts` links the classes of a project and checks the rules between them. `classes.ts` answers which method or variable a name means.
- Run on a class that extends SysTestCase starts each test method with an object of its own: new, setUp, test, tearDown.
- A program that asks something with Dialog or Box waits (`waiting` in `vm.ts`). The state is plain data, so breakpoints can use the same way later.

## State after step 4

- Conformance: 545 pass, 37 skipped, 235 open, 0 wrong. The open ones all need .NET. New reasons in the skip list: table maps, tables that extend another table, validity periods, views, data entities, SysDa, a query file, the SQL text.
- `src/engine/tables.ts`: a table file is its code followed by a comment `/*@table` with the fields and indexes as JSON, one per line. So the lines of the code have the same numbers in the file and in the editor.
- `src/engine/select.ts` checks the statements for tables, `src/engine/data` runs them: `query.ts` searches and joins, `change.ts` runs the `_recordset` forms, `store.ts` holds the rows and the transactions, `show.ts` writes the rows for the Data panel.
- `src/engine/practice`: 10 practice tables and DirPartyTable (names of customers and vendors), with made-up rows for the companies `dat` and `nord`. They are part of every project, and their names cannot be used again.
- Records, Query, QueryRun, SysQuery, DictTable, DictField, RecordInsertList and RecordSortedList are in `library/records.ts` and `library/query.ts`.
- Page: a table file has a grid for its fields and indexes, and the code editor for its methods. The Data panel shows up to 500 rows of a table and has a Reset with undo. After a run, the rows of the project are stored in IndexedDB (`src/store/rows.ts`). A stopped program keeps what it committed. Test runs store nothing.

## State after step 5

- Working versions (`src/store/versions.ts`): a run without an error keeps a version of each own file it used, with time and output, the last 20 per file. A run with the same text replaces the newest version. They can be opened, compared and restored.
- .zip (`src/store/zip.ts`, `archive.ts`): files, folders and the changed rows of a project. The old versions are not in it.
- `src/examples.ts`: the 20 examples. `tests/examples.txt` holds the expected output. The results with rows were calculated by hand from `practice/rows.ts`. A copy of each example is tested too.
- `src/fixed.ts`: the examples and the practice tables are projects that nobody can change. They are not stored.
- COMPATIBILITY.md is made by `tests/compatibility.ts`. It stops when a function has no test, or when a snippet without .NET is open. The numbers of functions that are checked stand at its top.
- `.github/workflows/tests.yml` runs all tests on each push. It also fetches the public vendor project for the six rule tests.
- The same workflow puts the page on GitHub Pages after a push to main, but only when all tests pass. The repo needs Pages with the source "GitHub Actions".

## State after step 6

- T-SQL (`src/engine/sql`): lexer, parser, `bind.ts` (names and types), `run.ts`, `stored.ts` (procedures and functions), `session.ts` (variables, transactions, errors). It works on the rows of the practice tables, the tables of the project and those that a script creates. `library/sql.ts` has the classes that X++ uses for it.
- `tests/sql-compare.ts` makes random queries and compares the results with SQLite, which is part of Node. No SQL Server was used.
- Folders on the computer: `store/folder.ts` compares three states (file, page, last time) and decides what to write, `folder-links.ts` keeps the handle of the folder in IndexedDB. When both sides changed, the page asks. Only Chrome and Edge can do this, others import a folder.
- System classes written in X++ (`src/engine/system/files.ts`): RunBase, SysOperation, RandomGenerate, Stack and others. Events of tables, pre and post handlers are in `handlers.ts`.
- Help in the editor: `insight.ts` says what stands at a place (hover, parameters, definition), `word-help.ts` explains the keywords, `habits.ts` knows words of other languages, `rename.ts` and `format.ts` change the code. A `Diagnostic` can have `fixes`, which the Error List shows as a button.
- `rename.ts` compiles the result again and refuses it when it would break something.
- Ctrl+P finds files, F1 finds commands (`ui/palette.ts`), Ctrl+Shift+B checks the whole project.
- Look: four themes, white, dark, red and navy. Until somebody chooses, the page is light or dark as the computer is. Dark has the colours of "Rimuru Tempest" and red those of "Rias: Crimson" from Doki Theme (MIT); comments, keywords and the accent are lighter than there, because every text needs a contrast of at least 4.5. The keys go down when they are pressed, Run stays down while a program runs. A phone gives a short tap on each key. Without motion when the computer asks for it. All colours are variables at the top of `style.css`; those of the code are in `code-colours.ts`. The navy theme has colours of its own. Up to 480 px width, one button goes from theme to theme, because the header has no room for four samples. `tests/themes.test.ts` measures the contrast in each theme.

## How it is built

- `src/engine`: no UI code. `lexer` → `parser` (syntax tree in `ast`) → `checker` (names and types, writes into the tree) → `codegen` → `vm`. `engine.ts` is the way in, `complete.ts` makes the suggestions.
- The numbers in the switch of `vm.ts` are those of `Op` in `bytecode.ts`. A test compares them.
- `lexer.ts` replaces macros while it reads. Each token keeps the place in the file, so an error inside of a macro is shown where the macro is used.
- `runtime.ts` holds what a value is and how it becomes text. date and utcdatetime are plain numbers, and `Box` keeps their type inside of an anytype or a container.
- `library`: one file per group of functions. The list drives the checker, the VM and the suggestions.
- An enum file is JSON with one element per line, so that line 2 is the first element (`enums.ts`).
- `src/worker`: the same worker runs twice, once to check code while typing and once to run programs. Stop asks the program to end, and after 0.7 s throws its worker away.
- `src/store`: `workspace.ts` holds projects, folders and files and knows nothing of the browser. `db.ts` writes them to IndexedDB and tells other tabs.
- `src/ui` and `app.ts`: the page, without a framework.

## Decisions

- An unknown type, class or function is not called wrong. The message says that it may belong to Dynamics 365. This keeps "your code is wrong" apart from "the playground does not know this".
- Run is stopped only by errors in the open file and in files it uses, not by a half-written file next to it.
- Renaming a file also renames its class, because in F&O both always have the same name. When other files use the class, the page offers to change them too.
- Tests run with Node's own test runner and type stripping, so there is no test library. A method cannot be called `declare`, Node stumbles over it.
- A real result beats the reference. `num2Date` is one example: the reference is wrong by one day (case pG87).
- An error of the playground itself, such as "Not supported yet" or a limit, never reaches a catch. Otherwise a program could hide it and go on with a wrong result.
- A function stops with "Not supported yet" for values whose result no source tells, such as `subStr` from position 0 or `strCmp("a", "B")`.
- `retry` and `infolog.clear` take messages back, so the Infolog also removes them from the screen.
- Start values of class variables that call functions run in front of the constructor, those of the base class first. Static ones run before the program.
- The Object variable of X++ finds methods while the program runs (`SEND_LATE`).
- A constructor that takes values is not inherited, and a constructor without super() is refused when the base class has one. The documentation does not say what the real compiler does.
- curUserId gives Admin and sessionId gives 1. The company is dat, the snippets run in usmf as the real ones did.
- Limits of the playground: 5,000 open calls, 16 million characters in one text, 10,000 messages in the Infolog.
- The name is XFORGE++. The logo is an anvil, and the ++ flies off it as sparks. An address cannot hold a +, so the repo is `xforge`. The folder on the computer, the storage in the browser (`NAME` in `db.ts`, `KEY` in `view-state.ts`) keep the old name `xpp-playground`, so that nobody loses files.
- Fonts: Inter for the page and Atkinson Hyperlegible Mono for the code (both OFL). In the code font 0, O, 1, l and I look different, which helps somebody who learns to code.
- `dompurify` is raised to 3.5.2 in package.json, because npm audit reports the version that Monaco asks for.
- Monaco 0.58 lost the colours of the open text at the first change of the theme. `setTheme` in `monaco-editor.ts` works around it.
- The page can be open in two browser tabs. Each one remembers its own open files (`view-state.ts`).
- One database per project. The rows are stored by the name of the field, so a field can move or get a new neighbour without losing them.
- Joined data sources of a Query need `fetchMode(QueryFetchMode::One2One)`. Without it, the real QueryRun gives the records in a different way, which no source shows exactly, so the playground stops with a message.
- A `div` in a where calculates with decimals, as the case of the real compiler shows.
- Examples run on fresh practice rows each time and store nothing, so that they always give the same result.
- The code for .zip files is part of this project (140 lines), so there is no dependency for it. It uses the browser's own compression.
- The storage in the browser has version 3 (`items`, `data`, `versions`, `folders`), and it stays at 3. Files from older versions stay.
- Limits for tables: 100,000 rows in a table, 30 million rows looked at in one search.
- "Did you mean" needs a close name, at most one wrong letter in four. Otherwise the message hides that a class belongs to Dynamics 365.
- Methods on a text such as `.length()` are refused, with the X++ function in the message. The real compiler may allow some of them through .NET.
- The width of the file list and the height of the results are limited by the stylesheet, so that a small window does not change what somebody has chosen.

## Unverified

No source answers these. The behaviour here is an assumption:

- A variable declared inside a loop starts again with its empty value in every round.
- A method that ends without return gives the empty value of its type, without a compile error.
- strFmt rounds a half away from zero (the documentation only says "rounded"). A value that contains %2 is not replaced again.
- Two blocks next to each other can use the same variable name. `for (;;)` is allowed.
- `<` and `>` between texts: letters are confirmed (case pD09), the order of digits, signs and accents is not.
- The numbers of the enum Exception, except Error = 3 (case pH09). The numbers of some other system enums are not known either, and using them as a number stops with a message.
- ttsLevel while a finally block runs, and ttsabort inside of a second ttsbegin.
- changecompany to a company that does not exist works here.
- print calculates its values and shows nothing.
- In a class with several extensions, the wrappers run in the order of the files. The documentation allows any order.
- A failed assertion of SysTestCase ends the test method. The texts of the messages are those of the playground.
- Changing a collection while an enumerator goes through it stops with "Not supported yet".
- The time zone of the user is always UTC.
- An array as a parameter is shared with the caller. For an assignment this is confirmed (case pH93).
- What the variable of a `while select` holds after the loop ends (here it is empty).
- List, Set, Map, Array and Struct keep a copy of a record, and give a copy. For a container this is confirmed (case pM88). Until December 2026 they shared it, so a list that a `while select` had filled held the same record many times.
- update_recordset, delete_from and insert_recordset outside of a transaction work here when the table has no method of its own for it.
- Reals are stored with all their digits. A real database cuts them at the number of decimals of the field.
- Only CustGroup gives all fields for a `select` with a list of fields over its unique index (case pM24). Other cached tables of F&O probably do the same.
- `data()` copies the fields of the system too. `fieldCnt` counts only the fields of the table file.
- Two ranges of a Query on the same field: one of them must hold. Ranges on different fields: all of them.
- The text of the warning that validateWrite gives, and the texts of all error messages.
- The names of the enum CustVendorBlocked are from the docs, its numbers are not known.

For the names in "Without a source" of COMPATIBILITY.md, nobody has compared anything. The main points:

- setPrefix and getPrefix, infologData, str2Con, and how relations between the practice tables work in a Query.
- RunBase and the SysOperation classes: the order of the calls, and what the dialog shows.
- The order of data events, pre and post handlers, and that typeNew runs in front of the program.
- The macro `#OCCRetryCount` with RetryNum 5.

For T-SQL:

- The exact texts of the errors. The numbers are those of the reference.
- Numbers of RAND with a start value, and the names of constraints without a name.
- Cursors see the rows as they were when they were opened.
- A transaction that is still open at the end of a script is rolled back.
- Reals of X++ are decimal(32,6). Enums are their numbers.
- From X++: getInt and its sisters refuse columns of another type, NULL gives the empty value, and permissions are not checked.

These stop with "Not supported yet" at run time, because the right result is unknown: the smallest int or int64 divided by -1, and a real that is too large for the int or int64 it goes into.

## Known gaps

- Not there yet: most types of .NET, CommaTextIo and CommaIo, number sequences, the correction flag of a real, systemDateSet, numeralsToTxt, real2Int, Set.toString, Query.toString, DateTimeUtil::toFormattedStr, Common.caption, xUserInfo.
- datetime2Str has no text form, because the reference does not show one. strFmt and DateTimeUtil::toStr work.
- Undo after a delete brings the files back, but not their open tabs. A reload ends the chance to undo.
- On phones and tablets the editor has no renaming, no jump to a definition and no search inside of a file.
- The Infolog names the place of a runtime error, not of each info line.
- Not tried by hand: the folder window and the question for permission of a real Chrome (a stand-in was used), dropping a folder on the page, drag and drop in the tree, and a real phone.
