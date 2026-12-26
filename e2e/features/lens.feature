Feature: Lens file references
  Scenario: Preview citations and inspect the referenced file
    Given a Git Pi session with Lens references
    When I hover the parser table reference
    Then the preview highlights line 42 and shows its neighbors
    When I open the previewed file
    Then the file view opens at line 42 and I can scroll from the first line to the last
    When I open the later citation for that file
    Then the same file view highlights the later citation
    Then the other local citation forms open their referenced positions

  Scenario: Read a cited SQL file with continuous syntax highlighting
    Given a Git Pi session with Lens references
    When I open the SQL citation
    Then the full file retains syntax highlighting across the multiline comment

  Scenario: Resolve a filename and access a file outside the project
    Given a Git Pi session with Lens references
    Then a unique filename opens directly
    And I can choose between files with the same name
    And the external file link opens at its cited line
    And missing references stay plain and stale line numbers have a status
    And citations without file extensions open their referenced files
    And identifiers remain ordinary text
    And git output and commands link the files they mention
    And special filenames remain citations

  Scenario: Use Lens by keyboard and touch
    Given a Git Pi session with Lens references
    Then I can preview and open a reference by keyboard
    And I can open a reference by touch

  Scenario: Read file citations outside a Git project
    Given a non-Git Pi session with Lens references
    Then the assistant's file citations are ordinary text
