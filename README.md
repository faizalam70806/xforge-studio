# XFORGE Studio

Practise X++ development the way it is done in Visual Studio: design tables, forms, queries and security roles, write X++, build, synchronize and start. It runs in the browser, without a Dynamics 365 environment, a login or a server.

**Open it: https://faizalam70806.github.io/xforge-studio/studio/**

> **This is a learning tool.** It is not Microsoft's compiler, and it is not affiliated with Microsoft. Code that runs here must still be compiled in F&O.

Running X++ normally needs a development environment for Dynamics 365 Finance & Operations. That is a lot of money for somebody who only wants to learn the language, and Microsoft's free trial environments [do not support development with Visual Studio](https://learn.microsoft.com/en-us/power-platform/admin/unified-experience/admin-trials).

## Start it on your computer

With Node.js 24:

```bash
npm install
npm run dev
```

Then open http://localhost:5173/xforge-studio/studio/

## What Studio can do

- **Solutions, projects and a model**, with a Solution Explorer, an Application Explorer, Properties, Output, Error List, Infolog and Data in the places that you know, for the mouse and for the keyboard.
- **A designer for tables, data types and enums.** A table opens as a tree with its fields, field groups, indexes, relations, delete actions and methods. Properties says in one plain sentence what each property does, and which ones have no effect here.
- **The files are the XML files of F&O.** What Studio does not know stays in the file as it was. Export gives a .zip with the folders of a model, and Import reads it again. It is not an .axpp file, because there is no public description of that format.
- **Build** checks the code and the design. A click on an error opens the node of the design or the line of the code.
- **Synchronize** compares the tables with the database of the solution and shows the SQL for it: CREATE TABLE with DATAAREAID, PARTITION, RECID and RECVERSION, and ALTER TABLE after a change. It says which rows stand in the way of a unique index or of a shorter field, and asks before values go away.
- **Start** runs a class with the same engine and debugger as the playground. It says so when a table is not synchronized.
- **Relations and delete actions work.** validateField and validateWrite look for the related row, Restricted makes validateDelete false, and Cascade takes the related rows along.
- **Schema explorer:** the names of 6,023 tables of F&O with 66,304 fields, their data types and related tables. Ask "which tables have ItemId?", open the page of a table, walk through the map from table to table, or let it find the shortest path between two tables. For the practice tables and your own ones it writes the X++ `select` with the join, ready to run.
- **Open in Studio** in the menu of a project copies it. The project in the playground stays as it is.
- **Forms and extensions.** A right click on a table makes a form with the pattern Simple List or Details Master and a display menu item for it, and Start opens the form. Extensions add fields to a table and controls to a form, and Chain of Command and event handlers work for tables, classes, forms, data sources and buttons.

Studio is new. It has queries, and roles, duties and privileges, but a role does not limit yet what opens. Views and data entities are not there yet. The SQL shows what happens to the tables; the exact statements of F&O are not public and can differ. Nobody has built files from Studio in F&O.

The schema explorer shows the [Common Data Model](https://github.com/microsoft/CDM) by Microsoft, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), shortened and in another format; [NOTICE](NOTICE) says what was changed. It is of March 2022, so a real version can differ, and it does not have every table. It names the related tables but not the fields of the joins, and the page says so instead of guessing them.

To check that no file gets damaged, a test reads and writes the 339 tables, data types, enums and classes of [XppTools](https://github.com/TrudAX/XppTools) by Denis Trunin (MIT License) and compares every byte. These files are not part of this project; the test fetches them.

## The playground

<img src=".github/banner.svg" width="100%" alt="XFORGE++. Write X++ in your browser and see what it does. An anvil, and the two plus signs fly off it as sparks.">

Studio uses the engine of [XFORGE++](https://github.com/faizalam70806/xforge), the simple playground for X++: write it in the browser, press Run and see the result. The playground has its own repository and is open at https://faizalam70806.github.io/xforge/. This repository has a copy, because Studio needs its engine, debugger and editor, and because the button "Open in Studio" takes a project along. What the playground can do:

- **Editor** with X++ colours, suggestions and red underlines while you type. The mouse on a word explains it, F12 goes to its definition, F2 renames it in all files, and Shift+Alt+F puts the code in order. Phones and tablets have an editor of their own, with a row of signs and suggestions above the keyboard.
- **Errors in plain words.** Many have a button that repairs the line. Habits from Java, C#, Python and JavaScript, such as `System.out.println` or `elif`, are recognised and get the X++ way of writing it.
- **Build, Run and Stop.** The output appears in an Infolog. An endless loop does not freeze the page.
- **Debugger** with the keys of Visual Studio. A click beside a line sets a breakpoint, F10 and F11 go through the program step by step, and the Variables view shows every value and marks what the last step has changed. After an error it shows what the variables held at that moment.
- **Projects** with folders, classes, enums, tables, label files, SQL scripts and text files that a program can read and write. Everything saves itself in the browser.
- **Folders on your computer.** In Chrome and Edge, a project can be a real folder: the page reads and writes its `.xpp` and `.sql` files, so that other editors and Git can use them too. Other browsers can import a folder. All of them can download and upload a project as a .zip file.
- **Tables** with fields, indexes and methods, `select` with joins, groups and transactions, and a panel that shows the rows. A table can extend another one, and a view reads its rows from other tables. Small practice versions of CustTable, SalesLine and eight more tables are there from the start, with made-up rows.
- **Simple forms.** A form file shows the rows of one table in a grid, with buttons. Its form class, data source and buttons have the methods that F&O developers know, such as `init`, `active`, `validateWrite` and `clicked`. A form of F&O can do far more and looks different.
- **T-SQL.** A `.sql` file runs SELECT, INSERT, UPDATE, DELETE, MERGE, CREATE TABLE, procedures and more on the same rows. X++ can send SQL too, with `Connection` and `Statement`.
- **Working versions.** Each run without an error keeps that version of the file, the last 20 of them. You can open, compare and restore them.
- **Unit tests.** A class that extends SysTestCase shows for each test method whether it passed.
- **Files from Visual Studio.** Choose the folder of an F&O model, and its classes, enums and tables become a project here. The page lists what it had to leave out, such as forms and security. A project can go back as the XML files of F&O. Nobody has built such files in F&O yet, so check them there.
- **Share a program as a link.** The code is packed into the address itself, behind the `#`, which a browser does not send to any server. Whoever opens it gets the files as a new project. Nothing starts by itself.
- **Works without internet.** After the first visit, the page is on your computer and opens offline. Chrome and Edge can install it like an app, with the button under the files. On an iPhone or iPad, use Share and then Add to Home Screen.
- **26 exercises that check themselves**, from the first `info` to joins and transactions. Run calls your code with more values, says in plain words what is still wrong, and there are hints and a solution.
- **32 examples** from easy to hard.

## What it cannot do

Forms with more than a grid and buttons, reports, data entities, batch jobs, security and Microsoft's business logic are not part of it. The program then stops with "Not supported yet" and the line, because a wrong result would be worse.

So most programs from a real F&O project do not run here as they are, because they call Microsoft's code. Programs that need only the language, the system classes and the practice tables do.

[COMPATIBILITY.md](COMPATIBILITY.md) says for each function whether it was checked against the real compiler, only against the docs, or against no source at all.

Of .NET it knows the types that programs use most: `System.DateTime`, `TimeSpan`, `String`, `StringBuilder`, `Math`, `Convert`, collections, `Regex`, streams in memory and exceptions, with `using` and `byref`. Other types say "Not supported yet".

## How the results are checked

I have no F&O environment. The most important source is therefore a file with 817 X++ snippets and what the real compiler did with them. It is part of [MXTXppInterpreter](https://github.com/milnet92/MXTXppInterpreter) by Oriol Ribes Amenós, an X++ interpreter that runs inside of F&O. The file is here with its [MIT License](tests/conformance/LICENSE-MXTXppInterpreter).

| Snippets | |
| --- | --: |
| Same result as the real compiler | 743 |
| Left out, each with a [written reason](COMPATIBILITY.md#snippets-that-are-left-out-and-why) | 74 |
| Different result | 0 |

Whatever these snippets do not cover follows [Microsoft's reference](https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/dev-ref/xpp-language-reference). Points that no source answers are listed as [unverified](PROGRESS.md#unverified).

The .NET types were also compared with .NET 8, in [588 small pieces of code](tests/dotnet/cases.txt). F&O runs on the older .NET Framework 4. Where the two differ, the playground follows the documentation of the older one, and [the test](tests/dotnet.test.ts) lists these points.

The T-SQL part was not compared with a real SQL Server. It follows [Microsoft's T-SQL reference](https://learn.microsoft.com/en-us/sql/t-sql/language-reference), and each test run compares random queries with SQLite.

## Your code stays with you

The code runs in your browser and is stored only there, or in the folder that you choose. The page sends it nowhere. A browser can clear its storage, so use a folder or download a project as .zip when it matters to you.

## Run it on your computer

You need Node.js 24.

```bash
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm test` | runs all tests |
| `npm run conformance` | compares with the results of the real compiler |
| `npm run compatibility` | runs all tests and writes COMPATIBILITY.md |
| `npm run build` | builds both pages into `dist` |
| `npm run schema` | makes the files of the schema explorer again from their source |
| `npm run size` | after a build, checks that the playground has not become bigger |

## How it is built

TypeScript and Vite, without a framework. The engine in `src/engine` has no code for the page. It reads the text (lexer and parser), checks names and types, makes bytecode and runs it in a small virtual machine inside a Web Worker. Tables live in the memory of the worker, with joins and groups of its own. The T-SQL part has its own parser and works on the same rows. [PROGRESS.md](PROGRESS.md) has the details and the decisions.

The editor is [Monaco](https://github.com/microsoft/monaco-editor) (MIT License). Monaco does not support phones, so they get a smaller editor that is part of this project. The fonts are [Inter](https://fontsource.org/fonts/inter) for the page and [Atkinson Hyperlegible Mono](https://fontsource.org/fonts/atkinson-hyperlegible-mono) for the code (both SIL Open Font License). The dark and the red theme use the colours of "Rimuru Tempest" and "Rias: Crimson" from [Doki Theme](https://github.com/doki-theme/doki-master-theme) by Alex Simons (MIT License); a few are lighter here, so that every text is easy to read. The white and the navy theme have colours of their own. The artwork of that project is not used.

## License

[MIT](LICENSE). The data of the schema explorer in `public/schema` is by Microsoft, under CC BY 4.0, see [NOTICE](NOTICE).
